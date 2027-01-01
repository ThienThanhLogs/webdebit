/* Lõi nhập liệu Sổ khách (NHAP-LIEU-01, giao thức specs/so-khach-loi-nhap.md). Hàm thuần: nhận sự kiện, giữ con trỏ, số đang gõ, hàng đợi và kết quả
   từng số; không đụng trang, mạng, giờ hay số ngẫu nhiên. Cùng hình dạng taoLoi của scripts/kiem-nhap-lieu/mo-hinh.js để chạy đúng bộ chuỗi đó.
   Tác dụng đọc từ trạng thái: s.active là focus (null: không ở ô nào), s.draft và s.mo là ô đang mở (s.mo: ô chữ sai đã rời đi), s.notices là câu báo và
   khay, s.dialog là câu hỏi, s.chan là phạm vi đang dừng; pump() là lệnh cần gửi. Ô kế và chỗ về theo so-khach-v7-con-tro.js, mốc giấy xét sau cùng.
   Ô: { row: 'trip:11' | 'legacy:5', col: 'price' | 'fee:4' | 'fee:domestic' | 'line:9' | 'other' | 'date' }. Số tiền là chuỗi, lõi không tính tiền. */
const SoKhachV7LoiNhap = (() => {
  'use strict';
  // Trên trang là biến chung của gói, chạy bằng Node thì nạp file: chỉ một bản luật con trỏ.
  const Move = typeof SoKhachV7ConTro === 'undefined' ? require('./so-khach-v7-con-tro.js') : SoKhachV7ConTro;
  const DUNG = 'DUNG';   // ô dừng: đã qua hàng cuối
  const POLICY = { arrows: ['ignore', 'commit'], secondMove: ['hold', 'replace'] };
  const LY_DO = ['PRICE_ODD', 'FEE_CLEAR', 'COUNTED_CHANGES'];
  const MAT_DONG = ['ROW_MOVED', 'TRIP_NOT_FOUND', 'LEGACY_NOT_FOUND'];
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

  /** policy không có mặc định: mỗi khóa là một câu người dùng chưa trả lời (mục 8 của giao thức). hoi(intent): mã lý do phải hỏi tại ô, null là gửi luôn.
   * doc(text, cell): chữ trong ô → { value } hay { error }. */
  function tao({ order, cells, version, thang, session, policy, hoi, doc = docSan, book = null }) {
    for (const [name, values] of Object.entries(POLICY)) if (!values.includes(policy?.[name])) throw Error(`policy.${name} phải là ${values.join(' hoặc ')}.`);
    for (const name of Object.keys(policy)) if (!Object.hasOwn(POLICY, name)) throw Error(`policy lạ: ${name}.`);
    if (typeof session !== 'string' || !session) throw Error('Thiếu phiên: id lệnh là <phiên>:<số>.');
    if (typeof hoi !== 'function') throw Error('Thiếu hàm hoi(intent): lõi không tự biết số nào phải hỏi.');
    // moc: thứ tự chuyến lúc người dùng tự chọn ô. tuMay, tu: con trỏ do máy đưa tới (từ hàng nào), chưa gõ gì ở đó. cho: đang dừng, các số ở khay
    // từ lúc dừng tới giờ. ve: đang quay lại một số chờ, đây là chỗ đang chép dở. chan: phạm vi máy chủ đã bảo dừng ('tat' hay một tháng) → mã.
    // hang, loc: các hàng trên màn và có đang lọc Cần xử lý. tro: trạng thái của luật con trỏ. mo: ô chữ sai đã rời đi, còn mở.
    // daDoi: dòng → lần đổi ngày đã lưu { truoc, sau, thang }, cho Hoàn tác.
    const s = { order: [...order], active: null, draft: null, outbox: [], so: { version, cells: new Map(cells) }, notices: [], loose: '', saved: new Set(), results: new Map(), dialog: false,
      moc: [...order], tuMay: false, tu: null, cho: null, ve: null, thang: chupThang(thang), chan: new Map(), hang: new Map(), loc: false, tro: Move.start(), thangXem: null, mo: new Map(),
      daDoi: new Map() };
    let n = 0, soCau = 0;

    const cuaO = o => s.outbox.findLast(c => c.op !== 'add' && khoa(c.addr) === khoa(o));
    const choHoi = o => s.outbox.find(c => c.state === 'ask' && c.op !== 'add' && khoa(c.addr) === khoa(o));
    const soTrongSo = o => s.so.cells.get(khoa(o)) ?? null;
    // Màn hiện số đang chờ (gửi hay hỏi) sau cùng của ô, không có thì số trong sổ.
    const shown = o => { const c = cuaO(o); return c ? c.value : soTrongSo(o); };
    // Số người gõ đang thấy ở ô. Chưa có khoản, chưa có số và '0' là ba thứ khác nhau.
    function thanhDaThay(o, value) {
      if (value === null) return { state: COT_CUA_DONG.includes(o.col) ? 'null' : 'missing' };
      return { state: 'value', [o.col === 'date' ? 'text' : 'vnd']: value };
    }
    function daThay(o) {
      const cho = choHoi(o);
      if (cho) return { ...cho.saw };   // máy chủ chưa từng thấy số đang chờ
      const saw = { ...thanhDaThay(o, shown(o)), month: s.thang.get(o.row) };
      const counted = o.row.startsWith('legacy:') && lamThanhTien(o.col) ? s.so.cells.get(`${o.row}|counted`) : null;
      if (counted !== null && counted !== undefined) saw.counted = counted;
      return saw;
    }

    const neu = (kind, addr, value, extra) => { const cau = { id: `${session}:k${soCau += 1}`, kind, addr, value, ...extra }; s.notices.push(cau); return cau; };
    const ketThuc = (c, result, code) => s.results.set(c.id, code ? { result, code } : { result });
    const boLenh = c => s.outbox.splice(s.outbox.indexOf(c), 1);
    const thoiCho = c => { boLenh(c); ketThuc(c, 'dropped', 'REPLACED'); };
    // Câu "chưa lưu" tại ô. doc chỉ có ở số đụng số người khác: màn đã có số của họ chưa, có rồi mới được ghi đè.
    function chuaLuu(c, result, code, doc) {
      ketThuc(c, result, code);
      const cau = neu('xung-dot', c.addr, c.value, { id: c.id, result, code, at: c.at, thang: c.saw.month, op: c.op, loai: c.loai, dongY: c.dongY, ...kemGhiChu(c.note) });
      if (doc !== undefined) cau.doc = doc;
    }
    const xungDot = (c, doc) => chuaLuu(c, 'conflict', 'CELL_CHANGED', doc);
    // Gõ lại lưu được thì gỡ câu của các số gõ trước nó ở đúng ô đó.
    const goCau = c => { s.notices = s.notices.filter(x => !(x.kind === 'xung-dot' && x.at < c.at && khoa(x.addr) === khoa(c.addr))); };

    // ---- khay "Chưa vào ô nào" ----
    const vaoKhay = (value, note) => { const cau = neu('chua-vao-o', null, value, kemGhiChu(note)); s.cho?.push(cau); };
    const catKhay = () => { if (s.loose) { vaoKhay(s.loose); s.loose = ''; } };
    // Số từ khay đặt vào ô: chưa phải lệnh, còn đi theo tay bấm cho tới khi Enter.
    function dat(cau) {
      s.notices = s.notices.filter(x => x !== cau);
      s.draft = { addr: s.active, saw: daThay(s.active), text: cau.value, khay: true, ...kemGhiChu(cau.note) };
    }
    function traKhay() {
      const cau = neu('chua-vao-o', null, s.draft.text, kemGhiChu(s.draft.note));
      s.draft = null;
      return cau;
    }
    // Chuyến đã xóa hay sang tháng khác: việc chưa gửi của nó về khay kèm chỗ cũ, không tự bay vào ô nào (kể cả ở lần bấm kế).
    // Lệnh xóa trắng không có số để cất, chỉ còn câu nhắc là chưa xóa.
    const veKhay = (x, code) => neu(x.value === null ? 'chua-xoa' : 'chua-vao-o', null, x.value, { tu: x.addr, loai: x.loai, code, ...kemGhiChu(x.note) });
    const lac = (row, thang) => s.thang.get(row) !== thang;
    function xetHang() {
      const maLac = row => (s.thang.has(row) ? 'ROW_MOVED' : row.startsWith('legacy:') ? 'LEGACY_NOT_FOUND' : 'TRIP_NOT_FOUND');
      for (const c of s.outbox.filter(x => (x.state === 'wait' || x.state === 'ask') && lac(x.addr.row, x.saw.month))) {
        const ma = maLac(c.addr.row);
        boLenh(c); ketThuc(c, 'dropped', ma); veKhay(c, ma);   // bản sổ mới
      }
      for (const x of s.notices.filter(y => y.kind === 'xung-dot' && lac(y.addr.row, y.thang))) {
        s.notices = s.notices.filter(y => y !== x);
        veKhay(x, maLac(x.addr.row));
      }
      for (const [o, d] of s.mo) if (lac(d.addr.row, d.saw.month)) { s.mo.delete(o); veKhay({ addr: d.addr, value: d.text, note: d.note }, maLac(d.addr.row)); }
    }

    // Ô đứng đó gõ số là số vào luôn. Ô Khác, ô ngày phải mở ra trước; ô sổ không nhận (diec: chỉ đọc, chưa có đơn giá) thì số vào khay.
    const nhanSo = o => !!o && o.row !== DUNG && o.col !== 'other' && o.col !== 'date' && !s.hang.get(o.row)?.diec?.includes(o.col);

    // ---- luật con trỏ (so-khach-v7-con-tro.js) ----
    const choO = o => ({ month: s.thang.get(o.row) ?? s.thangXem, row: o.row === DUNG ? null : o.row, col: o.col });
    const cacHang = () => s.order.map(row => {
      const h = s.hang.get(row);
      return { row, shown: h?.shown ?? true, empty: h?.empty ?? soTrongSo({ row, col: 'price' }) === null, work: h?.work ?? false, doubt: h?.doubt, loose: h?.loose,
        waiting: s.outbox.some(c => c.state === 'ask' && c.addr.row === row && c.addr.col === 'price') };
    });
    const bang = {
      get rows() { return cacHang(); },
      get todo() { return s.loc; },
      kindOf(cho) {
        if (cho.row === null) return 'blank';
        const o = { row: cho.row, col: cho.col };
        return choHoi(o) ? 'waiting' : shown(o) === null ? 'blank' : 'filled';
      },
    };
    // how: 'on' (Enter), 'down', 'up', 'back' (bấm). typed: ô vừa rời có gõ một số.
    const den = (o, how, typed = false) => {
      s.thangXem = s.thang.get(o.row) ?? s.thangXem;
      s.tro = Move.arrive(s.tro, choO(o), how, bang, typed);
    };
    const roi = () => { s.tro = Move.leave(s.tro); };

    // ---- con trỏ ----
    const dung = () => { s.active = null; s.ve = null; s.cho ??= []; roi(); };
    const chonO = (o, how = 'back', typed = false) => { s.active = o; s.tuMay = false; s.moc = [...s.order]; den(o, how, typed); };
    // Từ hàng a tới hàng b còn đúng như giấy lúc người dùng chọn ô không.
    const dungGiay = (a, b) => { const giay = doan(s.moc, a, b); return giay !== null && giay === doan(s.order, a, b); };
    // Ô kế, null khi không còn chắc. Luật con trỏ chọn hàng (bỏ hàng ẩn, hàng giấy có thể không có), mốc giấy xét sau cùng.
    function duoi(o, how = 'enter', given = false) {
      if (o.row !== DUNG && !s.order.includes(o.row)) return null;
      const tu = choO(o), rows = cacHang();
      if (given && Move.unsure(s.tro, rows, tu)) return { row: DUNG, col: o.col };
      const tim = Move.step(rows, tu, how, s.loc);
      if (tim === null && how === 'up') return o;
      const row = tim ?? DUNG;
      return dungGiay(o.row, row) ? { row, col: o.col } : null;
    }
    function sang(how, given) {
      const o = s.active;
      if (!o || (o.row === DUNG && how !== 'up')) return;
      const toi = duoi(o, how, given);
      if (!toi) { dung(); return; }
      if (toi.row !== o.row) { s.tuMay = true; s.tu = o.row; }
      s.active = toi;
      den(toi, how === 'enter' ? 'on' : how, given);
    }
    // Chỗ đang đứng còn chắc không: chuyến còn đó, và ô máy đưa tới thì hàng vừa xong vẫn nằm ngay cạnh. thangCu: tháng theo bản sổ trước.
    function xet(thangCu) {
      const o = s.active;
      if (!o || o.row === DUNG) return;
      if (!s.order.includes(o.row)) {
        const d = s.draft, luc = d?.saw.month ?? thangCu?.get(o.row);
        // Chuyến còn trong sổ, đúng tháng cũ: người ta đang xem chỗ khác, không phải bị xóa. Rời ô như giao thức mục 9 (5): số đang gõ tính như đã Enter.
        if (luc !== undefined && !lac(o.row, luc)) {
          if (d?.khay) traKhay(); else chot(true);
          s.active = null;
          s.ve = null;
          roi();
          return;
        }
        s.draft = null;
        dung();
        // Khoản có ghi chú vào khay thành một số riêng để giữ được ghi chú.
        if (d?.khay || d?.note !== undefined) vaoKhay(d.text, d.note); else if (d) s.loose = d.text;   // đang gõ dở thì gõ tiếp ở khay
        return;
      }
      if (s.tuMay && !dungGiay(s.tu, o.row)) dung();
    }
    // Câu hỏi về Thành tiền mở khi con trỏ tới ô: số người dùng đọc trước khi đồng ý là số lúc này.
    function moCauHoi() {
      const c = s.active && choHoi(s.active);
      if (c?.code !== 'COUNTED_CHANGES') return;
      const counted = s.so.cells.get(`${c.addr.row}|counted`);
      if (counted !== null && counted !== undefined) c.saw = { ...c.saw, counted };
    }
    // Câu hỏi đóng thì người dùng về đúng nơi đang đứng, như trang hôm nay. Ghé ô chờ từ ô khác thì về đúng ô đó (ve, kèm mốc lúc chọn nó). Bỏ dở một
    // số rồi ghé thì theo luật con trỏ: Move.answered khi đã đồng ý, Move.places khi giữ lại. Không ghé: giữ lại hay Esc thì đứng tại ô; đồng ý một giá
    // thì đi tiếp, ô lúc tới đã chờ theo Move.answered (chỗ đang gõ dở, chưa biết thì hàng dưới), chưa chờ thì như Enter. Từ hai chỗ trở lên là không
    // chắc. tiep: đồng ý một giá, hay gõ số khác lúc đang ghé rồi Enter.
    function traLoiXong(tiep, given = false) {
      const ve = s.ve, o = s.active;
      s.ve = null;
      if (!o || (!ve && !tiep)) return;
      if (ve) Object.assign(s, { moc: ve.moc, cho: ve.cho });
      else if (s.tro.kind !== 'waiting') { sang('enter', given); moCauHoi(); return; }
      const cho = ve?.active ? [choO(ve.active)] : tiep ? Move.answered(s.tro, bang, given) : Move.places(s.tro);
      if (!cho.length) return;
      if (cho.length > 1) { dung(); return; }
      const toi = { row: cho[0].row ?? DUNG, col: cho[0].col };
      const veDung = ve?.active && khoa(ve.active) === khoa(toi);
      // Chuyến cần về đã xóa, hay chuyến ngay sau hàng gõ dở đã khác: không biết giấy tới đâu (mục 6).
      const ke = ve?.go && ve.go !== DUNG ? ve.moc[ve.moc.indexOf(ve.go) + 1] : undefined;
      const mat = toi.row !== DUNG && (veDung ? lac(toi.row, ve.thang) : !s.thang.has(toi.row));
      if (mat || (ke !== undefined && !dungGiay(ve.go, ke))) { dung(); return; }
      // Ô ở tháng khác đang không hiện: chưa xét được, bản sổ của tháng đó tới thì xét.
      const hien = toi.row === DUNG || s.order.includes(toi.row);
      if (hien && !(veDung ? !ve.tuMay || dungGiay(ve.tu, toi.row) : toi.row === o.row || dungGiay(o.row, toi.row))) { dung(); return; }
      s.tuMay = veDung ? ve.tuMay : toi.row !== o.row;
      s.tu = veDung ? ve.tu : o.row;
      s.active = toi;
      den(toi, 'on');
      moCauHoi();
    }

    // ---- từ số thành ý định ----
    const goi = c => {
      const y = { id: c.id, cell: diaChi(book, c.addr), op: c.op, value: c.value, at: c.at, source: c.source };
      if (c.loai !== undefined) y.type = c.loai;
      y.saw = c.saw;
      if (c.note !== undefined) y.note = c.note;
      return y;
    };
    // leaving: rời ô bằng chuột, không phải Enter.
    function xep(addr, op, saw, value, source, leaving = false, { loai, dongY, note } = {}) {
      const cu = op !== 'add' && choHoi(addr);
      if (cu) thoiCho(cu);
      n += 1;
      const c = { id: `${session}:${n}`, addr, op, saw, value, at: n, source, state: 'wait' };
      if (loai !== undefined) c.loai = loai;
      if (dongY) c.dongY = true;
      if (note !== undefined && (op === 'add' || (op === 'set' && addr.col.startsWith('line:')))) c.note = note;
      // Dán đã qua bước xem lại trước khi bấm Ghi; khoản cộng thêm không đè số nào.
      const lyDo = op !== 'add' && source === 'type' && !dongY ? hoi(goi(c)) : null;
      if (lyDo !== null) {
        if (!LY_DO.includes(lyDo)) throw Error(`hoi trả mã lạ: ${lyDo}.`);
        // Xóa trắng phí chỉ chờ hỏi khi rời ô (PHI-ROI-O-01); Enter là xóa luôn.
        if (lyDo !== 'FEE_CLEAR' || leaving) Object.assign(c, { state: 'ask', code: lyDo });
      }
      s.outbox.push(c);
    }
    function doiNgay(addr, saw, value) {
      const cu = cuaO(addr);
      // 'replace': lệnh đổi ngày trước chưa đi thì thay nó. Sổ chưa hề đổi nên số đã thấy là số lúc gõ lần đầu.
      if (policy.secondMove === 'replace' && cu?.state === 'wait') {
        boLenh(cu);
        ketThuc(cu, 'dropped', 'REPLACED');
        saw = cu.saw;
      }
      xep(addr, 'move', saw, value, 'type');
    }
    // Số đang gõ rời ô. false: chữ chưa đọc được, ô còn mở kèm lý do (d.loi).
    function chot(leaving = false) {
      const d = s.draft;
      if (!d) return true;
      const cho = choHoi(d.addr);
      let value = '';
      if (d.text.trim() !== '') {
        const kq = doc(d.text, diaChi(book, d.addr));
        if (kq.error !== undefined) { d.loi = kq.error; return false; }
        value = String(kq.value ?? '');
      }
      s.draft = null;
      // Gõ đúng số ô vốn có (hay xóa trắng giá đang chờ) là thôi chờ, không gửi gì.
      if (cho && (value === (giaTri(cho.saw) ?? '') || (value === '' && d.addr.col === 'price'))) { thoiCho(cho); return true; }
      if (value === '') {
        if (d.saw.state === 'value') xep(d.addr, d.addr.col.startsWith('line:') ? 'void' : 'clear', d.saw, null, 'type', leaving);
      } else if (!cho && value === giaTri(d.saw) && value === shown(d.addr) && !(d.note !== undefined && d.addr.col.startsWith('line:'))) {
        return true;   // gõ lại đúng số đang có, không kèm ghi chú của khoản: không có gì để gửi
      } else if (d.addr.col === 'date') doiNgay(d.addr, d.saw, value);
      else xep(d.addr, 'set', d.saw, value, 'type', leaving, { note: d.note });
      return true;
    }
    // Enter, ↓ và ↑.
    function di(how) {
      if (s.dialog && s.loose) { catKhay(); return; }
      catKhay();
      if (s.dialog) { s.dialog = false; return; }
      const given = Boolean(s.draft?.text.trim());
      if (!chot()) return;   // chữ sai: ô còn mở, không đi đâu
      // Đang ghé một số chờ: gõ số khác cũng là trả lời, và số chờ đã đi đường khác rồi thì vẫn về chỗ đang chép.
      if (s.ve) { traLoiXong(true, given); return; }
      sang(how, given && nhanSo(s.active));
      moCauHoi();
    }

    // Lệnh kế tiếp cần gửi, mỗi lúc một lệnh; null khi đang chờ trả lời hay hết việc. Số chờ hỏi không chặn ai.
    function pump() {
      if (s.chan.has('tat') || s.outbox.some(x => x.state === 'sent' || x.state === 'unsure')) return null;
      const c = s.outbox.find(x => x.state === 'wait' && !s.chan.has(x.saw.month));
      if (!c) return null;
      c.state = 'sent';
      return goi(c);
    }

    // Lệnh vừa lưu làm đổi Thành tiền (dòng sổ gốc) hay tổng của loại phí (khoản cộng thêm): số sau của cùng người đã thấy đúng như lệnh đó thì dời
    // theo; khác thì để nguyên cho máy chủ xét.
    function doiDaThay(c, doi) {
      const counted = doi.get(`${c.addr.row}|counted`), tong = c.op === 'add' ? doi.get(khoa(oDaThay(c))) : undefined;
      for (const x of [...s.outbox, s.draft]) {
        if (!x || x.addr.row !== c.addr.row) continue;
        if (counted !== undefined && c.saw.counted !== undefined && x.saw.counted === c.saw.counted) x.saw = { ...x.saw, counted };
        if (tong !== undefined && x.op === 'add' && x.loai === c.loai && giaTri(x.saw) === giaTri(c.saw)) x.saw = { ...x.saw, state: 'value', vnd: tong };
      }
    }
    // Số đang chờ hỏi còn hỏi được không. Dòng đang không vẽ thì chưa biết số của nó, để đó.
    function soatCho(c) {
      if (!s.order.includes(c.addr.row) || s.outbox.some(x => x !== c && cungO(x, c))) return;   // hay còn lệnh trước ở ô này chưa xong
      const co = soTrongSo(c.addr);
      if (co === c.value) { boLenh(c); ketThuc(c, 'same'); }
      else if (co !== giaTri(c.saw)) { boLenh(c); xungDot(c, true); }
    }
    const soatHoi = () => { for (const c of s.outbox.filter(x => x.state === 'ask')) soatCho(c); };
    // Sổ trên màn đã khác số lệnh này đã thấy, tức đã có số của người kia để chọn.
    const daCoSoKhac = c => soTrongSo(oDaThay(c)) !== giaTri(c.saw) || (c.saw.counted !== undefined && s.so.cells.get(`${c.addr.row}|counted`) !== c.saw.counted);

    const on = {
      digit(chu) {
        if (s.dialog || !nhanSo(s.active)) { s.loose += chu; return; }
        if (s.draft?.khay) traKhay();   // vừa đặt số từ khay rồi gõ thẳng
        s.tuMay = false;
        s.draft ??= { addr: s.active, saw: daThay(s.active), text: '' };
        s.draft.khay = false;
        delete s.draft.loi;
        s.draft.text += chu;
      },
      // Ô nhập đã mở (xóa bớt, gõ đè, ô ngày): cả chữ đang có trong ô. note: ghi chú đang có trong khung, cho ô một khoản (line:).
      input(text, { note } = {}) {
        if (s.dialog || !s.active || s.active.row === DUNG || s.active.col === 'other' || s.hang.get(s.active.row)?.diec?.includes(s.active.col)) { s.loose = text; return; }
        s.tuMay = false;
        const { loi: _cu, ...truoc } = s.draft ?? { addr: s.active, saw: daThay(s.active) };
        s.draft = { ...truoc, text, khay: false, ...kemGhiChu(note) };
      },
      enter() {
        // Enter ở ô đang chờ là mở ô để sửa, không phải đồng ý.
        if (!s.dialog && !s.draft && s.active && choHoi(s.active)) { catKhay(); return; }
        di('enter');
      },
      down() {
        if (policy.arrows === 'ignore' && s.draft) return;
        di('down');
      },
      up() {
        if (policy.arrows === 'ignore' && s.draft) return;
        di('up');
      },
      // Tiêu điểm tới một thứ không phải ô của lõi (ô chữ, nút, hộp): số đang gõ tính như đã Enter, chỗ đang gõ dở vẫn nhớ.
      leave() { on.click(null); },
      // o null: bấm ra ngoài bảng, không phải chọn ô. how: 'back' là chuột; Tab là 'on', Shift+Tab là 'up' (cùng cách gọi của luật con trỏ).
      click(o, how = 'back') {
        const tab = how !== 'back', truoc = s.active;
        catKhay();
        const theo = s.draft?.khay ? traKhay() : s.cho?.[0];
        const tu = s.draft ? s.draft.addr : null, vuaGo = Boolean(s.draft?.text.trim());
        if (!chot(true)) { s.mo.set(khoa(s.draft.addr), s.draft); s.draft = null; }   // ô gõ sai còn mở, người dùng sang chỗ khác
        else if (vuaGo && !tab) { const sau = duoi(tu, 'enter', true); if (sau) den(sau, 'on', true); }   // với luật con trỏ: như đã Enter rồi mới đi
        // Tab sang hàng khác cũng là đi theo giấy: giữa hai hàng đã xáo từ lúc chọn ô thì dừng.
        if (tab && o && truoc && truoc.row !== o.row && truoc.row !== DUNG && o.row !== DUNG && !dungGiay(truoc.row, o.row)) { s.dialog = false; dung(); return; }
        s.dialog = false;
        if (!o) { s.active = null; s.ve = null; roi(); return; }
        // Xét sau khi số vừa gõ đã rời ô: chính nó có thể vừa thành số chờ. Còn số đang theo tay bấm (từ khay hay lượt dừng) thì bấm là chọn ô cho nó.
        if (!theo && choHoi(o)) {
          // Quay lại một số chờ không phải chọn chỗ chép mới. Bỏ dở một số ở chỗ cũ (go: hàng đó) thì trả lời xong theo luật con trỏ.
          s.ve ??= { active: vuaGo ? null : s.active, go: vuaGo ? tu.row : null, thang: s.thang.get(s.active?.row), moc: s.moc, tuMay: s.tuMay, tu: s.tu, cho: vuaGo ? [] : s.cho };
          s.cho = null;
          chonO(o);   // mốc cũ nằm trong ve; mốc này cho việc làm ngay tại ô ghé
          moCauHoi();
          return;
        }
        s.cho = null;
        s.ve = null;
        chonO(o, how, tab && vuaGo);
        const con = s.mo.get(khoa(o));
        if (con) { s.mo.delete(khoa(o)); s.draft = con; return; }
        if (theo && nhanSo(o)) dat(theo);
      },
      // Bấm một số trong khay: nó vào ô đang chọn.
      pick(value) {
        const cau = s.notices.find(x => x.kind === 'chua-vao-o' && x.value === value);
        if (!cau || s.dialog || s.draft || !nhanSo(s.active)) return;
        s.cho = null;
        s.tuMay = false;
        dat(cau);
      },
      // Trả lời câu hỏi ở ô con trỏ đang đứng. Chỉ đúng true là đồng ý, đúng false là bỏ.
      answer(dongY) {
        const c = !s.draft && !s.dialog && s.active && choHoi(s.active);
        if (!c || typeof dongY !== 'boolean') return;
        if (dongY) Object.assign(c, { state: 'wait', dongY: true });
        else { boLenh(c); ketThuc(c, 'dropped', 'DECLINED'); }
        traLoiXong(dongY && c.addr.col === 'price');
      },
      // Delete, Backspace ở ô chờ: bỏ số đó, con trỏ ở yên.
      drop() {
        const c = !s.draft && !s.dialog && s.active && choHoi(s.active);
        if (!c) return;
        boLenh(c);
        ketThuc(c, 'dropped', 'DECLINED');
        s.ve = null;
      },
      esc() {
        if (!s.draft && !s.loose && !s.dialog) { if (s.ve || (s.active && choHoi(s.active))) traLoiXong(false); return; }
        if (s.draft?.khay) traKhay();
        s.draft = null;
        s.loose = '';
        s.dialog = false;
      },
      ask() { s.dialog = true; },
      // Gọi lúc bấm Ghi: số đã thấy chụp ở lúc này. Dòng trống bỏ qua đúng một hàng; tới hàng không còn chắc thì các giá còn lại vào khay.
      paste(o, values) {
        catKhay();
        if (s.draft?.khay) traKhay();
        if (!chot(true)) { s.mo.set(khoa(s.draft.addr), s.draft); s.draft = null; }
        s.cho = null;
        s.ve = null;
        if (!s.active || khoa(s.active) !== khoa(o)) chonO(o);   // dán ở ô đã chọn từ trước thì mốc vẫn là lúc chọn
        s.tuMay = false;
        let at = o;
        const daDan = [];
        for (const value of values) {
          if (!at) s.cho ??= [];
          if (value !== '') {
            if (nhanSo(at) && soTien(value)) { xep(at, 'set', daThay(at), value, 'paste'); daDan.push(at); }
            else vaoKhay(value);
          }
          if (nhanSo(at)) at = duoi(at, 'down');
        }
        if (daDan.length) s.tro = Move.pasted(s.tro, daDan.map(choO), at && choO(at), bang);
      },
      // Cộng một khoản ở ô Khác: không đè số nào, số đã thấy là tổng của đúng loại phí đó. saw: khung đã chụp ở chữ số đầu thì thắng số lõi đang có;
      // tháng và Thành tiền khung không đưa thì lấy của lõi.
      add(row, type, value, { note, saw } = {}) {
        const nay = daThay({ row, col: `fee:${type}` }), { state: _s, vnd: _v, ...nen } = nay;
        xep({ row, col: 'other' }, 'add', saw ? { ...nen, ...saw } : nay, value, 'type', false, { loai: type, note });
      },
      // Hoàn tác lần đổi ngày đã lưu: lệnh move mới về ngày cũ, số đã thấy là ngày và tháng lần đó để lại, nên đồng nghiệp đổi tiếp thì máy chủ chặn.
      // Không hỏi lại. false: không có gì để hoàn tác, hay ô còn lệnh chưa xong.
      undo(addr) {
        const d = s.daDoi.get(addr.row);
        if (!d || addr.col !== 'date' || s.outbox.some(c => cungO(c, { addr, op: 'move' }))) return false;
        xep(addr, 'move', { state: 'value', text: d.sau, month: d.thang ?? s.thang.get(addr.row) }, d.truoc, 'undo');
        return true;
      },
      // r.cells: các ô đổi vì chính lệnh này (Thành tiền của dòng sổ gốc, tổng của loại phí vừa thêm).
      reply(id, r) {
        const c = s.outbox.find(x => x.id === id);
        if (!c || c.state === 'wait' || c.state === 'ask') return;   // lệnh đã có kết quả, hay chưa đi
        if (r.lost) { c.state = 'unsure'; c.mat = true; return; }
        const code = r.ok ? null : r.code ?? 'CELL_CHANGED';
        // Khóa tháng dừng tháng đó, mất quyền dừng cả sổ: lệnh đứng yên chỗ cũ, cùng id và số đã thấy, tới khi người dùng bấm gửi tiếp.
        // Đổi ngày sang tháng đang khóa thì chỉ lệnh đó bị từ chối. Lệnh từng mất trả lời mà gặp mất quyền thì vẫn chưa rõ.
        if (code === 'FORBIDDEN' || (code === 'MONTH_LOCKED' && c.op !== 'move')) {
          c.state = c.mat && code === 'FORBIDDEN' ? 'unsure' : 'wait';
          s.chan.set(code === 'FORBIDDEN' ? 'tat' : c.saw.month, code);
          return;
        }
        boLenh(c);
        if (r.ok || code === 'NO_CHANGE') {
          ketThuc(c, r.ok ? 'saved' : 'same');
          if (r.ok) s.saved.add(id);
          if (c.op !== 'add') goCau(c);
          if (r.ok && c.op === 'move') {
            if (c.source === 'undo') s.daDoi.delete(c.addr.row);
            else if (giaTri(c.saw) !== null) s.daDoi.set(c.addr.row, { truoc: giaTri(c.saw), sau: c.value, thang: r.month ?? null });
          }
          const doi = new Map(r.cells ?? []);
          doiDaThay(c, doi);
          // Bản sổ mới hơn đã tới trước câu trả lời này thì nó đã gồm lượt ghi, có khi cả số người khác ghi sau: không đè lại.
          if (r.version > s.so.version) {
            s.so.version = r.version;
            if (c.op !== 'add') s.so.cells.set(khoa(c.addr), c.value);
            for (const [o, value] of doi) s.so.cells.set(o, value);
          }
        } else if (MAT_DONG.includes(code)) {
          ketThuc(c, 'refused', code);
          veKhay(c, code);
          for (const x of s.outbox.filter(x => x.addr.row === c.addr.row && x.saw.month === c.saw.month)) { boLenh(x); ketThuc(x, 'dropped', code); veKhay(x, code); }
          return;   // không số nào trong sổ lộ ra: số chờ xét ở bản sổ sau (mục 7 điểm 6)
        } else if (code === 'CELL_CHANGED') {
          const doc = daCoSoKhac(c);
          xungDot(c, doc);   // số bị máy chủ từ chối
          for (const x of s.outbox.filter(x => cungO(x, c))) { boLenh(x); chuaLuu(x, 'dropped', 'CELL_STOPPED', doc); }
        } else { chuaLuu(c, 'refused', code); return; }
        soatHoi();
      },
      // Chưa rõ kết quả: gửi lại đúng lệnh cũ, cùng id.
      retry() {
        const c = s.outbox.find(x => x.state === 'unsure');
        if (!c) return null;
        c.state = 'sent';
        return goi(c);
      },
      // Gọi ngay sau khi màn vẽ xong. moiOrder: các chuyến của tháng đang hiện, đúng thứ tự. thang: tháng của mọi dòng còn trong sổ, kể cả dòng đang
      // không hiện. rows: mỗi hàng { row, shown, empty, work, doubt, loose, diec: các cột sổ không nhận số }; todo: đang lọc Cần xử lý.
      snapshot(v, moiCells, moiOrder, { thang: moiThang, rows = [], todo = false } = {}) {
        const thangMoi = chupThang(moiThang), thangCu = s.thang;
        if (v < s.so.version) return;
        s.so = { version: v, cells: new Map(moiCells) };
        s.order = [...moiOrder];
        s.thang = thangMoi;
        s.hang = new Map(rows.map(h => [h.row, h]));
        s.loc = todo;
        // Tháng lần đổi ngày để lại: đọc ở bản sổ đầu tiên còn hiện đúng ngày đó (hay không đưa ô ngày).
        for (const [row, d] of s.daDoi) if (d.thang === null && s.thang.has(row) && (s.so.cells.get(`${row}|date`) ?? d.sau) === d.sau) d.thang = s.thang.get(row);
        xetHang();
        for (const x of s.notices) if ('doc' in x) x.doc = true;
        soatHoi();
        xet(thangCu);   // hết xét bản sổ mới
      },
      // "Ghi số của tôi": lệnh mới, số đã thấy là số của người kia đang hiện cạnh đó, máy chủ vẫn so lại. Chỉ số gõ sau cùng của ô, và ô không còn
      // số nào khác của mình đang gõ hay đang chờ.
      mine(id) {
        const x = s.notices.find(y => y.id === id && y.doc);
        if (!x || s.dialog || !s.order.includes(x.addr.row)) return;
        if ((s.draft && cungO(s.draft, x)) || s.mo.has(khoa(x.addr)) || s.outbox.some(c => cungO(c, x))) return;
        if (s.notices.findLast(y => 'doc' in y && cungO(y, x)) !== x) return;
        s.notices = s.notices.filter(y => y !== x);
        // Cột phí: lời đồng ý hay lệnh xóa cũ là cho số cũ, số của đồng nghiệp phải được hỏi lại (PHI-ROI-O-01).
        const phi = x.addr.col !== 'price';
        xep(x.addr, x.op, daThay(oDaThay(x)), x.value, 'type', phi, phi ? { ...x, dongY: false } : x);
      },
      // Màn không còn chỗ giữ ở ô này (cột vừa bị bỏ, chữ sai đã nêu cạnh ô): bỏ chữ sai và số chờ hỏi, không gửi gì.
      forget(addr) {
        s.mo.delete(khoa(addr));
        const c = choHoi(addr);
        if (c) { boLenh(c); ketThuc(c, 'dropped', 'GONE'); }
      },
      // × ở câu báo hay ở khay. Với số đụng số người khác: giữ số của họ.
      dismiss(id) {
        s.notices = s.notices.filter(x => x.id !== id);
        if (s.cho) s.cho = s.cho.filter(x => x.id !== id);
      },
      // Chỉ người dùng bấm mới gửi tiếp. phamVi: 'tat' hay một tháng; bỏ trống là tất cả.
      resume(phamVi) { if (phamVi) s.chan.delete(phamVi); else s.chan.clear(); },
    };
    return { s, on, pump, shown };
  }

  return { tao, DUNG, POLICY, LY_DO };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7LoiNhap;
