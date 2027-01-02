/* Lõi nhập liệu Sổ khách (NHAP-LIEU-01, giao thức specs/so-khach-loi-nhap.md). Hàm thuần: nhận sự kiện, giữ con trỏ, số đang gõ, hàng đợi và kết quả
   từng số; không đụng trang, mạng, giờ hay số ngẫu nhiên. Cùng hình dạng taoLoi của scripts/kiem-nhap-lieu/mo-hinh.js để chạy đúng bộ chuỗi đó.
   Tác dụng đọc từ trạng thái: s.active là focus (null: không ở ô nào), s.draft và s.mo là ô đang mở (s.mo: ô chữ sai đã rời đi), s.notices là câu báo và
   khay, s.dialog là câu hỏi, s.chan là phạm vi đang dừng; pump() là lệnh cần gửi. Ô kế và chỗ về theo so-khach-v7-con-tro.js, mốc giấy xét sau cùng.
   Ô: { row: 'trip:11' | 'legacy:5', col: 'price' | 'fee:4' | 'fee:domestic' | 'line:9' | 'other' | 'date' }. Số tiền là chuỗi, lõi không tính tiền. */
const SoKhachV7LoiNhap = (() => {
  'use strict';
  // Trên trang là biến chung của gói, chạy bằng Node thì nạp file.
  const Move = typeof SoKhachV7ConTro === 'undefined' ? require('./so-khach-v7-con-tro.js') : SoKhachV7ConTro;
  const Khay = typeof SoKhachV7LoiKhay === 'undefined' ? require('./so-khach-v7-loi-khay.js') : SoKhachV7LoiKhay;
  const Dan = typeof SoKhachV7LoiDan === 'undefined' ? require('./so-khach-v7-loi-dan.js') : SoKhachV7LoiDan;
  const POLICY = { arrows: ['ignore', 'commit'], secondMove: ['hold', 'replace'] };
  const LY_DO = ['PRICE_ODD', 'FEE_CLEAR', 'COUNTED_CHANGES'];
  const MAT_DONG = ['ROW_MOVED', 'TRIP_NOT_FOUND', 'LEGACY_NOT_FOUND'];
  const { DUNG, khoa, giaTri, docSan, doan, lamThanhTien, cungO, oDaThay, cungLoai, kemGhiChu, diaChi, chupThang, thanhDaThay, nhinCua } = typeof SoKhachV7LoiO === 'undefined' ? require('./so-khach-v7-loi-o.js') : SoKhachV7LoiO;

  /** policy không có mặc định: mỗi khóa là một câu người dùng chưa trả lời (mục 8 của giao thức). hoi(intent): mã lý do phải hỏi tại ô, null là gửi luôn.
   * doc(text, cell): chữ trong ô → { value } hay { error }. */
  function tao({ order, cells, version, thang, session, policy, hoi, doc = docSan, book = null }) {
    for (const [name, values] of Object.entries(POLICY)) if (!values.includes(policy?.[name])) throw Error(`policy.${name} phải là ${values.join(' hoặc ')}.`);
    for (const name of Object.keys(policy)) if (!Object.hasOwn(POLICY, name)) throw Error(`policy lạ: ${name}.`);
    if (typeof session !== 'string' || !session) throw Error('Thiếu phiên: id lệnh là <phiên>:<số>.');
    if (typeof hoi !== 'function') throw Error('Thiếu hàm hoi(intent): lõi không tự biết số nào phải hỏi.');
    // moc: thứ tự chuyến lúc người dùng tự chọn ô. tuMay, tu: con trỏ do máy đưa tới (từ hàng nào), chưa gõ gì ở đó. cho: đang dừng, các số ở khay từ lúc dừng
    // tới giờ. ve: chỗ để về khi con trỏ rời chỗ đang chép dở (so-khach-v7-loi-khay.js). chan: phạm vi máy chủ đã bảo dừng ('tat' hay một tháng) → mã.
    // hang, loc: các hàng trên màn và có đang lọc Cần xử lý. tro: trạng thái của luật con trỏ. mo: ô chữ sai đã rời đi, còn mở.
    // daDoi: dòng → ngày trang này lưu sau cùng { sau, thang, roi: các tháng nợ chuyến đã rời }, cho Hoàn tác và khay.
    const s = { order: [...order], active: null, draft: null, outbox: [], so: { version, cells: new Map(cells) }, notices: [], loose: '', saved: new Set(), results: new Map(), dialog: false,
      moc: [...order], tuMay: false, tu: null, cho: null, ve: null, thang: chupThang(thang), chan: new Map(), hang: new Map(), loc: false, tro: Move.start(), thangXem: null, mo: new Map(), daDoi: new Map() };
    let n = 0, soCau = 0;

    const cuaO = (o, outbox = s.outbox) => outbox.findLast(c => c.op !== 'add' && khoa(c.addr) === khoa(o));
    const choHoi = (o, outbox = s.outbox) => outbox.find(c => c.state === 'ask' && c.op !== 'add' && khoa(c.addr) === khoa(o));
    const soTrongSo = (o, so = s.so) => so.cells.get(khoa(o)) ?? null;
    // Màn hiện số đang chờ (gửi hay hỏi) sau cùng của ô, không có thì số trong sổ.
    const shown = (o, nhin = s) => { const c = cuaO(o, nhin.outbox); return c ? c.value : soTrongSo(o, nhin.so); };
    const daCoSo = o => shown(o) !== null;
    function daThay(o) {
      const nhin = s.nhin ?? s, cho = choHoi(o, nhin.outbox);   // s.nhin: bản nhìn lúc bấm, khi đang gõ lại phím đã giữ
      if (cho) return { ...cho.saw };   // máy chủ chưa từng thấy số đang chờ
      const saw = { ...thanhDaThay(o, shown(o, nhin)), month: nhin.thang.get(o.row) };
      const counted = o.row.startsWith('legacy:') && lamThanhTien(o.col) ? nhin.so.cells.get(`${o.row}|counted`) : null;
      if (counted !== null && counted !== undefined) saw.counted = counted;
      return saw;
    }

    const neu = (kind, addr, value, extra) => { const cau = { id: `${session}:k${soCau += 1}`, kind, addr, value, ...extra }; s.notices.push(cau); return cau; };
    const ketThuc = (c, result, code) => s.results.set(c.id, code ? { result, code } : { result });
    const boLenh = c => s.outbox.splice(s.outbox.indexOf(c), 1);
    const thoiCho = c => { boLenh(c); ketThuc(c, 'dropped', 'REPLACED'); };
    // Câu "chưa lưu" tại ô. doc, moi chỉ có ở số đụng số người khác. doc: mine() nhận, theo giám khảo. moi: màn đã vẽ số của người kia thật chưa (ô khác số đã
    // thấy, hay bản mới hơn bản lúc bị từ chối): có rồi màn mới nói "sổ đang có" và đưa hai nút (mục 10 điểm 11).
    function chuaLuu(c, result, code, doc, moi = doc && daVe(c)) {
      ketThuc(c, result, code);
      const cau = neu('xung-dot', c.addr, c.value, { id: c.id, result, code, at: c.at, thang: c.saw.month, op: c.op, loai: c.loai, dongY: c.dongY, ...kemGhiChu(c.note) });
      if (doc !== undefined) Object.assign(cau, { doc, moi, saw: c.saw, ban: s.so.version });
    }
    const xungDot = (c, doc) => chuaLuu(c, 'conflict', 'CELL_CHANGED', doc);
    // Gõ lại lưu được thì gỡ câu của các số gõ trước nó ở đúng ô đó.
    const goCau = c => { s.notices = s.notices.filter(x => !(x.kind === 'xung-dot' && x.at < c.at && khoa(x.addr) === khoa(c.addr))); };

    // ---- khay "Chưa vào ô nào" (so-khach-v7-loi-khay.js) ----
    const { cotDang, cotVe, mocVe, giuMoc, chuyenDi, vaoKhay, giuODung, goKhoiCau, catKhay, dat, traKhay, veKhay, phimKhay } = Khay.tao(s, { neu, choO: o => choO(o), daThay });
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
    const choO = o => ({ month: o.thang ?? s.thang.get(o.row) ?? s.thangXem, row: o.row === DUNG ? null : o.row, col: o.col });   // o.thang: ô dừng của tháng đang không vẽ
    const cacHang = () => s.order.map(row => {
      const h = s.hang.get(row);
      return { row, shown: h?.shown ?? true, empty: h?.empty ?? soTrongSo({ row, col: 'price' }) === null, work: h?.work ?? false, doubt: h?.doubt, loose: h?.loose,
        waiting: s.outbox.some(c => (c.state === 'ask' || c.source === 'paste') && c.addr.row === row && c.addr.col === 'price') };   // giá dán còn trên đường: giấy đã qua
    });
    const bang = {
      get rows() { return cacHang(); },
      get todo() { return s.loc; },
      kindOf(cho) {
        if (cho.row === null) return 'blank';
        const o = { row: cho.row, col: cho.col };
        return choHoi(o) ? 'waiting' : daCoSo(o) ? 'filled' : 'blank';
      },
    };
    // how: 'on' (Enter), 'down', 'up', 'back' (bấm). typed: ô vừa rời có gõ một số.
    const den = (o, how, typed = false) => {
      s.thangXem = s.thang.get(o.row) ?? s.thangXem;
      s.tro = Move.arrive(s.tro, choO(o), how, bang, typed);
    };
    const roi = () => { s.tro = Move.leave(s.tro); };

    // ---- con trỏ ----
    const O_DUNG = { row: DUNG, col: 'price' };
    // Dừng vì hàng kế không còn chắc (mục 6): với luật con trỏ là vừa có một số không biết của chuyến nào, nên trả lời số chờ xong vẫn dừng.
    const dung = (given = false) => { if (s.active && !(s.cho && s.active.row === DUNG)) s.cot = cotDang(s.active); s.active = null; s.ve = giuMoc(); s.cho ??= []; den(O_DUNG, 'on', given); den(O_DUNG, 'on', true); };
    // Tới ô dừng như trang hôm nay: hết hàng, hay nhiều chỗ có thể.
    const toiDung = (given = false, het = s.het, thang) => { s.het = het; s.active = { ...O_DUNG, ...(thang && { thang }) }; s.tuMay = false; den(s.active, 'on', given); };
    const chonO = (o, how = 'back', typed = false) => { s.active = o; s.tuMay = false; s.moc = [...s.order]; den(o, how, typed); };
    // Từ hàng a tới hàng b còn đúng như giấy lúc người dùng chọn ô không.
    const dungGiay = (a, b) => { const giay = doan(s.moc, a, b); return giay !== null && giay === doan(s.order, a, b); };
    // Ô kế, null khi không còn chắc. Luật con trỏ chọn hàng (bỏ hàng ẩn, hàng giấy có thể không có), mốc giấy xét sau cùng.
    function duoi(o, how = 'enter', given = false) {
      if (o.row !== DUNG && !s.order.includes(o.row)) return null;
      const tu = choO(o), rows = cacHang();
      if (given && Move.unsure(s.tro, rows, tu)) return O_DUNG;
      const tim = Move.step(rows, tu, how, s.loc);
      if (tim === null && how === 'up') return o;
      const row = tim ?? DUNG;
      return dungGiay(o.row, row) ? { row, col: o.col } : null;
    }
    // giay: có xét "giấy có thể không có hàng này" không (mặc định: khi vừa gõ một số).
    function sang(how, given, giay = given) {
      const o = s.active;
      if (!o || (o.row === DUNG && how !== 'up')) { if (given) den(O_DUNG, 'on', true); return; }
      if (how === 'down' && !given && Move.step(cacHang(), choO(o), 'down', s.loc) === null) return;   // hết hàng: đứng yên
      const toi = duoi(o, how, giay);
      if (!toi) { dung(given); return; }
      if (toi.row === DUNG) { toiDung(given, { col: o.col, end: Move.below(cacHang(), choO(o), s.loc).row === null }); return; }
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
          s.ve = giuMoc();
          roi();
          return;
        }
        s.draft = null;
        dung();
        // Khoản có ghi chú vào khay thành một số riêng để giữ được ghi chú.
        if (d?.khay || d?.note !== undefined) vaoKhay(d.text, d.note, d.khay ? d.cot ?? null : d.addr.col); else if (d) s.loose = d.text;   // đang gõ dở thì gõ tiếp ở khay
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
    // Trả lời xong thì về đâu là việc của luật con trỏ (Move.answered, Move.places), như trang hôm nay: một chỗ thì tới đó, nhiều chỗ là không chắc, chưa biết
    // chỗ nào thì đứng tại ô. Lõi chỉ thêm mục 6: chuyến đó còn không, và hàng ngay trên nó có còn như trên giấy (moc lúc chưa ghé).
    function veCho(cho, given = false) {
      const ve = s.ve, ghe = ve?.cot !== undefined;   // ghe: đang ghé một số chờ
      if (ghe || cho.length) s.ve = null;
      if (!cho.length) return;
      if (ve) s.moc = ve.moc;
      // Chuyến đó vừa bị xóa, sang tháng khác, hay hàng trên nó không còn như trên giấy: không chắc (mục 6), số gõ tiếp giữ ở khay.
      const mat = ({ month, row }) => {
        // Vừa có chuyến thêm ở cuối, hay chuyến cuối vừa mất. Về ô dừng của tháng đang không vẽ thì không có gì để so.
        if (row === null) return s.order.some(r => s.thang.get(r) === month) && s.moc.at(-1) !== s.order.at(-1);
        const tren = s.moc[s.moc.indexOf(row) - 1];
        return s.thang.get(row) !== month || (s.order.includes(row) && tren !== undefined && !dungGiay(tren, row));
      };
      if (ve?.cho) s.cho = ve.cho;
      // Dừng ở đây thì người ta vẫn đang chép cột của chỗ định về, không phải cột của ô vừa ghé: số gõ tiếp mang cột đó.
      if ((ve?.cho && ve.dungLai) || cho.some(mat) ||(cho.length > 1 && s.moc.join() !== s.order.join())) { if (ghe) { s.cot = ve.cot; s.active = null; if (!ve.dungLai) s.cho = null; } dung(given); return; }   // trước lượt ghé chưa dừng thì đây là lượt dừng mới
      const [{ month, row, col }] = cho;
      if (cho.length > 1) { toiDung(given, { col: 'price', end: false }); return; }
      if (row === null) { toiDung(given, { col, end: Boolean(s.het?.end) }, month === s.thangXem ? undefined : month); return; }
      const tren = s.moc[s.moc.indexOf(row) - 1];
      s.active = { row, col };
      s.tuMay = tren !== undefined;
      s.tu = tren ?? null;
      den(s.active, 'on', given);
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
      if (op === 'set' && source === 'type' && !addr.col.startsWith('line:')) goKhoiCau(addr, value);   // sửa khoản không phải số đã nêu ở dòng tổng
      n += 1;
      const c = { id: `${session}:${n}`, addr, op, saw, value, at: n, source, state: 'wait' };
      if (loai !== undefined) c.loai = loai;
      if (dongY) c.dongY = true;
      if (source === 'paste') c.told = new Set(s.notices);   // các câu đã nêu từ trước lúc dán
      if (note !== undefined && (op === 'add' || (op === 'set' && addr.col.startsWith('line:')))) c.note = note;
      // Dán đã qua bước xem lại trước khi bấm Ghi; khoản cộng thêm không đè số nào.
      const lyDo = op !== 'add' && source === 'type' && !dongY ? hoi(goi(c)) : null;
      if (lyDo !== null) {
        if (!LY_DO.includes(lyDo)) throw Error(`hoi trả mã lạ: ${lyDo}.`);
        // Xóa trắng phí chỉ chờ hỏi khi rời ô (PHI-ROI-O-01); Enter là xóa luôn.
        if (lyDo !== 'FEE_CLEAR' || leaving) Object.assign(c, { state: 'ask', code: lyDo });
      }
      s.outbox.push(c);
      return c.id;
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
        if (d.addr.col.startsWith('fee:')) s.goLai = { addr: d.addr, value };   // bản sổ mới hơn chưa vẽ: trang so lại và nói
        return true;   // gõ lại đúng số đang có, không kèm ghi chú của khoản: không có gì để gửi
      } else if (d.addr.col === 'date') doiNgay(d.addr, d.saw, value);
      else xep(d.addr, 'set', d.saw, value, 'type', leaving, { note: d.note });
      return true;
    }
    // Với luật con trỏ, ô này đã được gõ một số chưa: ô phí gõ rồi trở về đúng số đang có là chưa gõ gì.
    function daGo(d) {
      if (!d?.text.trim()) return false;
      if (d.khay || d.addr.col === 'price') return true;
      const kq = doc(d.text, diaChi(book, d.addr));
      return kq.error !== undefined || String(kq.value ?? '') !== (giaTri(d.saw) ?? '');
    }
    // Enter, ↓ và ↑.
    function di(how) {
      if (s.dialog && s.loose) { catKhay(); return; }
      const given = daGo(s.draft) || Boolean(s.loose);   // số sổ không nhận (vào khay) cũng là một số trên giấy
      catKhay();
      if (s.dialog) { s.dialog = false; return; }
      if (!chot()) return;   // chữ sai: ô còn mở, không đi đâu
      // Gõ số khác ở ô lúc tới đã chờ cũng là trả lời.
      if ((how === 'enter' || given) && s.active && s.tro.kind === 'waiting') { veCho(Move.answered(s.tro, bang, given), given); return; }
      s.ve = given && !(s.active && cotDang(s.active) === 'other') ? null : giuMoc();   // gõ trên ô Khác không làm chỗ gõ dở mới
      sang(how, given);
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
      // Người vừa xóa hay sửa một khoản và đã lưu: số nào của họ còn đối chiếu tổng cũ của loại đó thì dời theo tổng mới, trừ lệnh xóa chờ hỏi có từ trước.
      if (c.addr.col.startsWith('line:')) for (const [o, moi] of doi) {
        const [row, col] = o.split('|');
        if (row !== c.addr.row || !col.startsWith('fee:')) continue;
        const cu = String(BigInt(moi ?? 0) + BigInt(c.saw.vnd ?? 0) - BigInt(c.value ?? 0));
        for (const x of [...s.outbox, s.draft]) {
          if (!x || x.addr.row !== row || giaTri(x.saw) !== cu || oDaThay(x).col !== col || x.state === 'ask' && x.value === null && x.at < c.at) continue;
          const { vnd: _v, ...nen } = x.saw;
          x.saw = moi === null ? { ...nen, state: 'missing' } : { ...nen, state: 'value', vnd: moi };
        }
      }
    }
    // Số đang chờ hỏi còn hỏi được không. Dòng đang không vẽ thì chưa biết số của nó, để đó.
    function soatCho(c) {
      if (!s.order.includes(c.addr.row) || s.outbox.some(x => x !== c && cungO(x, c))) return;   // hay còn lệnh trước ở ô này chưa xong
      // Khoản của chính mình còn đang xóa hay sửa: tổng loại phí trên màn là của việc đó, chưa phải số người khác.
      if (c.addr.col.startsWith('fee:') && s.outbox.some(x => x.state !== 'ask' && x.addr.row === c.addr.row && x.addr.col.startsWith('line:'))) return;
      const co = soTrongSo(c.addr);
      if (co === c.value) { boLenh(c); ketThuc(c, 'same'); }
      else if (co !== giaTri(c.saw)) { boLenh(c); xungDot(c, true); }
    }
    const soatHoi = () => { for (const c of s.outbox.filter(x => x.state === 'ask')) soatCho(c); };
    // Sổ trên màn đã khác số lệnh này đã thấy, tức đã có số của người kia để chọn.
    const daCoSoKhac = c => soTrongSo(oDaThay(c)) !== giaTri(c.saw) || (c.saw.counted !== undefined && s.so.cells.get(`${c.addr.row}|counted`) !== c.saw.counted);
    // Trang vẽ đè số đang gửi của mình lên sổ, nên ô trùng số đó chưa phải số của người kia. Khoản thêm thì ô là tổng đã cộng.
    const daVe = c => daCoSoKhac(c) && ![c, ...s.outbox.filter(y => cungO(y, c))]
      .some(y => soTrongSo(oDaThay(c)) === (y.op === 'add' ? String(BigInt(giaTri(y.saw) ?? 0) + BigInt(y.value)) : y.value));

    const on = {
      digit(chu) {
        // Số đã bắt đầu ở khay thì đi hết ở khay: bảng vẽ lại giữa chừng làm ô đang đứng nhận số được cũng không cắt số làm đôi.
        if (s.loose || s.dialog || !nhanSo(s.active)) { s.loose += chu; return; }
        if (s.draft?.khay) traKhay();   // vừa đặt số từ khay rồi gõ thẳng
        s.tuMay = false;
        if (s.ve?.cot === undefined) s.ve = null;   // gõ ở đây thì đây là chỗ đang gõ dở
        s.cot = cotDang(s.active);
        s.draft ??= { addr: s.active, saw: daThay(s.active), text: '' };
        s.draft.khay = false;
        delete s.draft.loi;
        s.draft.text += chu;
      },
      // Ô nhập đã mở (xóa bớt, gõ đè, ô ngày): cả chữ đang có trong ô. note: ghi chú đang có trong khung, cho ô một khoản (line:).
      input(text, { note } = {}) {
        if (s.dialog || !s.active || s.active.row === DUNG || s.active.col === 'other' || s.hang.get(s.active.row)?.diec?.includes(s.active.col)) { s.loose = text; return; }
        s.tuMay = false;
        // Số lấy từ khay còn trong ô mà chữ đổi: số đó về khay trước, như digit(). Gõ nối sau nó thì chỉ phần mới là số; xóa trắng là thôi đặt, không phải lệnh xóa.
        if (s.draft?.khay) {
          const cu = traKhay().value;
          if (text === '') return;
          if (text.length > cu.length && text.startsWith(cu)) text = text.slice(cu.length);
        }
        if (s.ve?.cot === undefined) s.ve = null;
        s.cot = s.active.col;
        const { loi: _cu, ...truoc } = s.draft ?? { addr: s.active, saw: daThay(s.active) };
        s.draft = { ...truoc, text, khay: false, ...kemGhiChu(note) };
      },
      // opened: ô đang mở để sửa trên màn.
      enter(opened = false) {
        // Enter ở ô đang chờ là mở ô để sửa, không phải đồng ý.
        if (!opened && !s.dialog && !s.draft && s.active && choHoi(s.active)) { catKhay(); return; }
        di('enter');
      },
      down() {
        if (policy.arrows === 'ignore' && s.draft) return;
        di('down');
      },
      up() {
        if (policy.arrows === 'ignore' && s.draft) return;
        if (s.active?.row === DUNG && giuODung()) { catKhay(); return; }
        di('up');
      },
      // Tiêu điểm tới một thứ không phải ô của lõi (ô chữ, nút, hộp): số đang gõ tính như đã Enter, chỗ đang gõ dở vẫn nhớ.
      // cho: ô không phải của lõi mà tiêu điểm vừa tới (chữ, ngày, Thành tiền…), { row, col }. Luật con trỏ cần biết: đi ngang một hàng khác với bỏ ra ngoài bảng.
      leave(cho = null, how = 'back') { on.click(null, how, cho); },
      // Nút đếm vừa bấm ở tháng này: trả lời xong thì về chỗ đang gõ dở của tháng này. Đang ở ngoài bảng thì như đứng ở ô dừng, để vẫn nhớ chỗ đó.
      turn(month) {
        s.tro = Move.turn(s.tro, month);
        on.anchor(month);
      },
      // Sang tháng khác theo nút đếm thì con trỏ rời bảng giữa chừng: neo lại ở ô dừng, không cất tờ đang giữ, để trả lời xong còn về đó.
      anchor(month) { if (!s.tro.at) s.tro = { ...s.tro, at: { month, row: null, col: 'price' } }; },
      // o null: bấm ra ngoài bảng, không phải chọn ô. how: 'back' là chuột; Tab là 'on', Shift+Tab là 'up' (cùng cách gọi của luật con trỏ).
      click(o, how = 'back', ngang = null) {
        const tab = how !== 'back', truoc = s.active, le = Boolean(s.loose);
        catKhay();
        const dau = s.draft?.khay ? traKhay() : s.cho?.[0], theo = dau && cungLoai(dau.cot, o?.col) ? dau : undefined;   // khác loại cột: số ở lại khay
        const tu = s.draft ? s.draft.addr : s.active, vuaGo = le || daGo(s.draft);
        if (!chot(true)) { s.mo.set(khoa(s.draft.addr), s.draft); s.draft = null; }   // ô gõ sai còn mở, người dùng sang chỗ khác
        else if (vuaGo && !(how === 'on' && o)) {   // với luật con trỏ: như đã Enter rồi mới đi. Chỉ Tab là đi thẳng sang ô kế
          const sau = tu && tu.row !== DUNG ? duoi(tu, 'enter', true) : O_DUNG;
          if (sau?.row === DUNG && tu && tu.row !== DUNG) s.het = { col: tu.col, end: Move.below(cacHang(), choO(tu), s.loc).row === null };
          den(sau ?? O_DUNG, 'on', true);
          if (!sau) den(O_DUNG, 'on', true);
        }
        // Tab sau khi gõ theo đà một số ở hàng mà giấy có thể không có: dừng như Enter.
        if (tab && (o || ngang) && vuaGo && truoc && truoc.row !== DUNG && Move.unsure(s.tro, cacHang(), choO(truoc))) { s.dialog = false; s.ve = giuMoc(); toiDung(true, { col: truoc.col, end: false }); return; }
        // Tab sang hàng khác cũng là đi theo giấy: giữa hai hàng đã xáo từ lúc chọn ô thì dừng.
        if (tab && o && truoc && truoc.row !== o.row && truoc.row !== DUNG && o.row !== DUNG && !dungGiay(truoc.row, o.row)) { s.dialog = false; dung(); return; }
        s.dialog = false;
        if (!o) {
          s.ve = truoc ? { moc: mocVe() } : giuMoc();
          s.active = null;
          if (ngang) s.tro = Move.arrive(s.tro, { month: s.thang.get(ngang.row) ?? s.thangXem, row: ngang.row, col: ngang.col }, how, bang, false); else roi();
          return;
        }
        // Xét sau khi số vừa gõ đã rời ô: chính nó có thể vừa thành số chờ. Còn số đang theo tay bấm (từ khay hay lượt dừng) thì bấm là chọn ô cho nó.
        if (!theo && choHoi(o)) {
          // Quay lại một số chờ không phải chọn chỗ chép mới: giữ thứ tự trên giấy của chỗ cũ.
          // dungLai: lúc ghé là đang dừng thật. Khay còn số mà con trỏ ở một chuyến (số dán không có hàng) thì không phải đang dừng.
          if (s.ve?.cot === undefined) s.ve = { moc: mocVe(), cho: s.cho, dungLai: !truoc || truoc.row === DUNG, cot: cotVe(truoc) };
          s.cho = null;
          chonO(o, how, how === 'on' && vuaGo);   // mốc cũ nằm trong ve; mốc này cho việc làm ngay tại ô ghé
          moCauHoi();
          return;
        }
        const xem = o.row !== DUNG && !(how === 'on' && vuaGo) && !theo && daCoSo(o);   // bấm ô đã có số là xem
        s.ve = xem || o.col === 'other' ? { moc: mocVe() } : null;   // ô Khác không bao giờ là chỗ gõ dở: thứ tự cũ còn nguyên
        s.cho = null; if (o.col === 'other') s.cotSo = cotVe(truoc);   // sang ô Khác: nhớ cột đang chép, cho cotVe
        if (o.row === DUNG) s.het = { col: 'price', end: false };   // tự bấm vào ô dừng: chưa chắc đã hết chuyến
        chonO(o, how, how === 'on' && vuaGo);
        const con = s.mo.get(khoa(o));
        if (con) { s.mo.delete(khoa(o)); s.draft = con; return; }
        if (theo && nhanSo(o)) dat(theo);
      },
      // Bấm một số trong khay: nó vào ô đang chọn.
      pick(value) {
        const cau = s.notices.find(x => x.kind === 'chua-vao-o' && x.value === value);
        if (!cau || s.dialog || s.draft || !nhanSo(s.active)) return;
        s.cho = null; if (s.ve?.cot === undefined) s.ve = null;
        s.tuMay = false;
        dat(cau);
      },
      // Trả lời câu hỏi ở ô con trỏ đang đứng. Chỉ đúng true là đồng ý, đúng false là bỏ.
      answer(dongY) {
        const c = !s.draft && !s.dialog && s.active && choHoi(s.active);
        if (!c || typeof dongY !== 'boolean') return;
        if (dongY) { boLenh(c); s.outbox.push(Object.assign(c, { state: 'wait', dongY: true })); }   // đồng ý lúc nào thì xếp hàng lúc đó
        else { boLenh(c); ketThuc(c, 'dropped', 'DECLINED'); }
        if (!dongY || c.addr.col !== 'price') veCho(Move.places(s.tro));
        else if (s.tro.kind === 'waiting') veCho(Move.answered(s.tro, bang, false));
        else { s.ve = null; sang('enter', false); moCauHoi(); }
      },
      // Delete, Backspace ở ô chờ: bỏ số đó, con trỏ ở yên. Đang ghé thì chỗ đang gõ dở, mốc giấy và lượt dừng của nó còn nguyên (s.ve).
      drop() {
        const c = !s.draft && !s.dialog && s.active && choHoi(s.active);
        if (!c) return;
        boLenh(c);
        ketThuc(c, 'dropped', 'DECLINED');
      },
      esc() {
        if (!s.draft && !s.loose && !s.dialog) { if (s.active && choHoi(s.active)) veCho(Move.places(s.tro)); return; }
        if (s.draft?.khay) traKhay();
        s.draft = null;
        s.loose = '';
        s.dialog = false;
      },
      // Esc ở ô dừng khi không còn gì đang gõ: đã đọc câu ở dòng tổng. Từ đây ↑ đi được.
      read() {
        s.notices = s.notices.filter(x => x.giay?.month !== s.thangXem);
        s.tro = { ...s.tro, chosen: true };
      },
      // Số đang gõ ở chỗ sổ không nhận thì xong, con trỏ ở yên.
      done() { catKhay(); }, phimKhay, chuyenDi, ...nhinCua(s),   // banNhin, theoBanNhin, chupPhi: phím gõ theo hàng giữ lại
      // Tới ô dừng mà không phải do gõ tiếp: gõ số lúc đang đứng ở một nút của bảng.
      stop(het) { toiDung(false, het); },
      ask() { s.dialog = true; },
      // Người tự bấm, mũi tên tới ô Khác, hay Esc ở khung của nó: lượt gõ mới ở đó, mốc giấy là bảng lúc này. Chỗ để về (s.ve) giữ thứ tự của nó.
      moi() { s.moc = [...s.order]; },
      // Gõ theo hàng (mục 8). moLuot: khung mở bằng gõ mà chưa chọn ô số nào từ trước thì lượt bắt đầu từ lúc mở. xongHang: khoản đã nhận thì xuống giá
      // hàng kế, vẫn lượt đó. Đã gõ phí cho hàng này nên giấy có nó: chỉ xét thứ tự.
      moLuot(row) { if (!s.moc.includes(row)) on.moi(); },
      xongHang(row) {
        s.active = { row, col: 'price' }; s.tuMay = false; s.cho = s.ve = null;
        den(s.active, 'on'); sang('enter', true, false); moCauHoi();
      },
      ...Dan.tao(s, { neu, catKhay, traKhay, vaoKhay, veKhay, chot, chonO, nhanSo, duoi, xep, daThay, choO, bang, soTrongSo }),   // paste, pasteAt, traDan
      // Khung ô Khác sửa hay xóa (value null) một khoản, khung đã hỏi xong: không dời con trỏ, mở ô hay đụng khay. Trả mã lệnh. saw: của sổ lõi chưa được vẽ.
      line(addr, value, { note, saw } = {}) {
        return xep(addr, value === null ? 'void' : 'set', { ...daThay(addr), ...saw }, value, 'type', false, { note });
      },
      // Cộng một khoản ở ô Khác: không đè số nào, số đã thấy là tổng của đúng loại phí đó. saw: khung đã chụp ở chữ số đầu thì thắng số lõi đang có;
      // tháng và Thành tiền khung không đưa thì lấy của lõi.
      add(row, type, value, { note, saw } = {}) {
        const nay = daThay({ row, col: `fee:${type}` }), { state: _s, vnd: _v, ...nen } = nay;
        xep({ row, col: 'other' }, 'add', saw ? { ...nen, ...saw } : nay, value, 'type', false, { loai: type, note });
      },
      // Hoàn tác ở một dòng mờ: lệnh move về iso, đúng ngày dòng đó in (chuyến có thể đã đổi thêm sau đó). Số đã thấy là ngày và tháng trang này lưu sau
      // cùng, nên đồng nghiệp đổi tiếp thì máy chủ chặn. Không hỏi lại. false: không có gì để hoàn tác, không có ngày, đã ở ngày đó, hay ô còn lệnh chưa xong.
      undo(addr, iso) {
        const d = s.daDoi.get(addr.row);
        if (!d || addr.col !== 'date' || !iso || iso === d.sau || s.outbox.some(c => cungO(c, { addr, op: 'move' }))) return false;
        xep(addr, 'move', { state: 'value', text: d.sau, month: d.thang ?? s.thang.get(addr.row) }, iso, 'undo');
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
          if (c.source === 'paste') goKhoiCau(c.addr, c.value, c.told);   // số gõ sau lúc dán mà trùng thì vẫn nêu
          if (r.ok && c.op === 'move') {
            const cu = s.daDoi.get(c.addr.row);   // Hoàn tác xong vẫn nhớ: dòng mờ của lần đổi khác còn nút
            if (cu || giaTri(c.saw) !== null) s.daDoi.set(c.addr.row, { sau: c.value, thang: r.month ?? null, roi: [...cu?.roi ?? [], c.saw.month] });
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
          const doc = daCoSoKhac(c), moi = daVe(c);
          xungDot(c, doc);   // số bị máy chủ từ chối
          for (const x of s.outbox.filter(x => cungO(x, c))) { boLenh(x); chuaLuu(x, 'dropped', 'CELL_STOPPED', doc, moi); }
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
      // Hàng nào đang hiện và có đang lọc Cần xử lý: đổi theo mỗi lần vẽ và mỗi lần bật, tắt bộ lọc.
      loc(rows, todo) { s.hang = new Map(rows.map(h => [h.row, h])); s.loc = todo; },
      // Gọi ngay sau khi màn vẽ xong. moiOrder: các chuyến của tháng đang hiện, đúng thứ tự. thang: tháng của mọi dòng còn trong sổ, kể cả dòng đang
      // không hiện. rows: mỗi hàng { row, shown, empty, work, doubt, loose, diec: các cột sổ không nhận số }; todo: đang lọc Cần xử lý. xem: tháng trên màn.
      snapshot(v, moiCells, moiOrder, { thang: moiThang, rows = [], todo = false, xem } = {}) {
        const thangMoi = chupThang(moiThang), thangCu = s.thang;
        if (v < s.so.version) return;
        s.so = { version: v, cells: new Map(moiCells) };
        s.order = [...moiOrder];
        s.thang = thangMoi;
        s.thangXem = xem ?? s.thang.get(s.order[0]) ?? s.thangXem;   // tháng chưa có chuyến thì chỉ trang biết
        on.loc(rows, todo);
        // Tháng lần đổi ngày để lại: đọc ở bản sổ đầu tiên còn hiện đúng ngày đó (hay không đưa ô ngày).
        for (const [row, d] of s.daDoi) if (d.thang === null && s.thang.has(row) && (s.so.cells.get(`${row}|date`) ?? d.sau) === d.sau) d.thang = s.thang.get(row);
        s.notices = s.notices.filter(x => !(x.giay?.row && soTrongSo(x.giay) === x.value));   // số nêu kèm hàng mà nay sổ đã có
        xetHang();
        for (const x of s.notices) if ('doc' in x) { x.doc = true; x.moi ||= v > x.ban || daVe(x); }   // vẽ lại bản cũ chưa phải là đã thấy số của người kia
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
      // Màn không còn chỗ giữ ở ô này (cột vừa bị bỏ): bỏ chữ sai và số chờ hỏi, không gửi gì. giuCho: chỉ chữ sai thôi (đã nêu cạnh ô), số chờ còn chờ.
      forget(addr, giuCho = false) {
        s.mo.delete(khoa(addr));
        const c = !giuCho && choHoi(addr);
        if (c) { boLenh(c); ketThuc(c, 'dropped', 'GONE'); }
      },
      // Rút một lệnh còn chờ tới lượt, chưa gửi gì (người dùng thôi chuyển tháng). false: đã đi, đã xong, đang chờ hỏi hay không có.
      cancel(id) {
        const c = s.outbox.find(x => x.id === id && x.state === 'wait');
        if (!c) return false;
        boLenh(c);
        ketThuc(c, 'dropped', 'DECLINED');
        return true;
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
