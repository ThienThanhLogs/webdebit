/* Lõi nhập liệu Sổ khách (NHAP-LIEU-01 chặng 2, giao thức specs/so-khach-loi-nhap.md). Hàm thuần: nhận sự kiện, giữ con trỏ, số đang gõ, hàng đợi và kết
   quả từng số; không đụng trang, mạng, giờ hay số ngẫu nhiên. Cùng hình dạng taoLoi của scripts/kiem-nhap-lieu/mo-hinh.js để chạy đúng bộ chuỗi đó.
   Tác dụng đọc từ trạng thái: s.active là focus (null: không ở ô nào), s.notices là câu báo và khay, s.dialog là câu hỏi; pump() là lệnh cần gửi.
   Ô: { row: 'trip:11' | 'legacy:5', col: 'price' | 'fee:4' | 'line:9' | 'other' | 'date' }. Số tiền là chuỗi đã chuẩn hóa, lõi không tính tiền. */
const SoKhachV7LoiNhap = (() => {
  'use strict';
  const DUNG = 'DUNG';   // ô dừng: đã qua hàng cuối
  const POLICY = { conflict: ['cell', 'queue'], arrows: ['ignore', 'commit'], secondMove: ['hold', 'replace'] };
  const LY_DO = ['PRICE_ODD', 'FEE_CLEAR', 'COUNTED_CHANGES'];
  const khoa = o => `${o.row}|${o.col}`;
  // Ô đứng đó gõ số là số vào luôn. Ô Khác và ô ngày phải mở ra trước.
  const nhanSo = o => !!o && o.row !== DUNG && o.col !== 'other' && o.col !== 'date';
  const soTien = text => /^-?\d+$/.test(text);
  const giaTri = saw => (saw.state === 'value' ? saw.vnd ?? saw.text : null);
  const ke = (ds, row, huong) => (row === DUNG ? (huong < 0 ? ds.at(-1) ?? DUNG : DUNG) : ds[ds.indexOf(row) + huong] ?? (huong > 0 ? DUNG : row));

  function diaChi(book, { row, col }) {
    const at = row.indexOf(':'), id = row.slice(at + 1);
    return { book, row: { kind: at < 0 ? 'trip' : row.slice(0, at), id: /^\d+$/.test(id) ? Number(id) : id }, col };
  }

  /** policy không có mặc định: mỗi khóa là một câu người dùng chưa trả lời (mục 8 của giao thức). hoi(intent): mã lý do phải hỏi tại ô, null là gửi luôn. */
  function tao({ order, cells, version, session, policy, hoi, book = null }) {
    for (const [name, values] of Object.entries(POLICY)) if (!values.includes(policy?.[name])) throw Error(`policy.${name} phải là ${values.join(' hoặc ')}.`);
    for (const name of Object.keys(policy)) if (!Object.hasOwn(POLICY, name)) throw Error(`policy lạ: ${name}.`);
    if (typeof session !== 'string' || !session) throw Error('Thiếu phiên: id lệnh là <phiên>:<số>.');
    if (typeof hoi !== 'function') throw Error('Thiếu hàm hoi(intent): lõi không tự biết số nào phải hỏi.');
    // moc: thứ tự chuyến lúc người dùng tự chọn ô. tuMay, huong: con trỏ do máy đưa tới (đi hướng nào), chưa gõ gì ở đó. cho: đang dừng, các số ở khay
    // từ lúc dừng tới giờ. ve: đang quay lại một số chờ, đây là chỗ đang chép dở.
    const s = { order: [...order], active: null, draft: null, outbox: [], so: { version, cells: new Map(cells) }, notices: [], loose: '', saved: new Set(), results: new Map(), dialog: false,
      moc: [...order], tuMay: false, huong: 1, cho: null, ve: null };
    let n = 0;

    const cuaO = o => s.outbox.findLast(c => c.op !== 'add' && khoa(c.addr) === khoa(o));
    const choHoi = o => s.outbox.find(c => c.state === 'ask' && c.op !== 'add' && khoa(c.addr) === khoa(o));
    const soTrongSo = o => s.so.cells.get(khoa(o)) ?? null;
    // Màn hiện số đang chờ (gửi hay hỏi) sau cùng của ô, không có thì số trong sổ.
    const shown = o => { const c = cuaO(o); return c ? c.value : soTrongSo(o); };
    // Số người gõ đang thấy ở ô. Chưa có khoản, chưa có số và '0' là ba thứ khác nhau.
    function thanhDaThay(o, value) {
      if (value === null) return { state: o.col === 'price' || o.col === 'date' ? 'null' : 'missing' };
      return { state: 'value', [o.col === 'date' ? 'text' : 'vnd']: value };
    }
    function daThay(o) {
      const cho = choHoi(o);
      if (cho) return { ...cho.saw };   // máy chủ chưa từng thấy số đang chờ
      const saw = thanhDaThay(o, shown(o)), counted = o.row.startsWith('legacy:') ? s.so.cells.get(`${o.row}|counted`) : null;
      if (counted !== null && counted !== undefined) saw.counted = counted;
      return saw;
    }

    const neu = (kind, addr, value, extra) => { const cau = { kind, addr, value, ...extra }; s.notices.push(cau); return cau; };
    const ketThuc = (c, result, code) => s.results.set(c.id, code ? { result, code } : { result });
    const boLenh = c => s.outbox.splice(s.outbox.indexOf(c), 1);
    const thoiCho = c => { boLenh(c); ketThuc(c, 'dropped', 'REPLACED'); };
    const chuaLuu = (c, result, code) => { ketThuc(c, result, code); neu('xung-dot', c.addr, c.value, { id: c.id, result, code, at: c.at }); };
    // Gõ lại lưu được thì gỡ câu của các số gõ trước nó ở đúng ô đó.
    const goCau = c => { s.notices = s.notices.filter(x => !(x.kind === 'xung-dot' && x.at < c.at && khoa(x.addr) === khoa(c.addr))); };

    // ---- khay "Chưa vào ô nào" ----
    const vaoKhay = value => { const cau = neu('chua-vao-o', null, value); s.cho?.push(cau); };
    const catKhay = () => { if (s.loose) { vaoKhay(s.loose); s.loose = ''; } };
    // Số từ khay đặt vào ô: chưa phải lệnh, còn đi theo tay bấm cho tới khi Enter.
    function dat(cau) {
      s.notices = s.notices.filter(x => x !== cau);
      s.draft = { addr: s.active, saw: daThay(s.active), text: cau.value, khay: true };
    }
    function traKhay() {
      const cau = neu('chua-vao-o', null, s.draft.text);
      s.draft = null;
      return cau;
    }

    // ---- con trỏ ----
    const dung = () => { s.active = null; s.cho ??= []; };
    const chonO = o => { s.active = o; s.tuMay = false; s.moc = [...s.order]; };
    // Hàng kế, null khi không còn chắc: hàng kế trên màn không phải hàng kế lúc người dùng chọn ô.
    function duoi(o, huong = 1) {
      if (o.row !== DUNG && !s.order.includes(o.row)) return null;
      const man = ke(s.order, o.row, huong), can = ke(s.moc, o.row, huong);
      return man === can ? { row: man, col: o.col } : null;
    }
    function sang(huong) {
      const o = s.active;
      if (!o || (o.row === DUNG && huong > 0)) return;
      const toi = duoi(o, huong);
      if (!toi) { dung(); return; }
      if (toi.row !== o.row) { s.tuMay = true; s.huong = huong; }
      s.active = toi;
    }
    // Chỗ đang đứng còn chắc không: chuyến còn đó, và ô máy đưa tới thì hàng vừa xong vẫn nằm ngay cạnh.
    function xet() {
      const o = s.active;
      if (!o || o.row === DUNG) return;
      if (!s.order.includes(o.row)) {
        const d = s.draft;
        s.draft = null;
        dung();
        if (d?.khay) vaoKhay(d.text); else if (d) s.loose = d.text;   // đang gõ dở thì gõ tiếp ở khay
        return;
      }
      if (s.tuMay && ke(s.moc, o.row, -s.huong) !== ke(s.order, o.row, -s.huong)) dung();
    }
    // Câu hỏi về Thành tiền mở khi con trỏ tới ô: số người dùng đọc trước khi đồng ý là số lúc này.
    function moCauHoi() {
      const c = s.active && choHoi(s.active);
      if (c?.code !== 'COUNTED_CHANGES') return;
      const counted = s.so.cells.get(`${c.addr.row}|counted`);
      if (counted !== null && counted !== undefined) c.saw = { ...c.saw, counted };
    }
    // Trả lời xong thì về chỗ đang chép dở, với mốc cũ.
    function veCho() {
      const ve = s.ve;
      s.ve = null;
      if (!ve) return;
      Object.assign(s, ve);
      xet();
    }

    // ---- từ số thành ý định ----
    const goi = c => {
      const y = { id: c.id, cell: diaChi(book, c.addr), op: c.op, value: c.value, at: c.at, source: c.source };
      if (c.saw) y.saw = c.saw;
      return y;
    };
    // leaving: rời ô bằng chuột, không phải Enter.
    function xep(addr, op, saw, value, source, leaving = false) {
      const cu = op !== 'add' && choHoi(addr);
      if (cu) thoiCho(cu);
      n += 1;
      const c = { id: `${session}:${n}`, addr, op, saw, value, at: n, source, state: 'wait' };
      // Dán đã qua bước xem lại trước khi bấm Ghi; khoản cộng thêm không đè số nào.
      const lyDo = op !== 'add' && source === 'type' ? hoi(goi(c)) : null;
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
    // Số đang gõ rời ô.
    function chot(leaving = false) {
      const d = s.draft;
      s.draft = null;
      if (!d) return;
      const cho = choHoi(d.addr);
      // Gõ đúng số ô vốn có (hay xóa trắng giá đang chờ) là thôi chờ, không gửi gì.
      if (cho && (d.text === (giaTri(cho.saw) ?? '') || (d.text === '' && d.addr.col === 'price'))) { thoiCho(cho); return; }
      if (d.text === '') {
        if (d.saw.state !== 'value') return;
        xep(d.addr, d.addr.col.startsWith('line:') ? 'void' : 'clear', d.saw, null, 'type', leaving);
      } else if (d.addr.col === 'date') doiNgay(d.addr, d.saw, d.text);
      else if (soTien(d.text)) xep(d.addr, 'set', d.saw, d.text, 'type', leaving);
      else neu('xung-dot', d.addr, d.text, { result: 'dropped', code: 'INVALID_AMOUNT', at: n });
    }
    // Enter, ↓ (huong 1) và ↑ (huong -1).
    function di(huong) {
      if (s.dialog && s.loose) { catKhay(); return; }
      catKhay();
      if (s.dialog) { s.dialog = false; return; }
      const traLoi = s.ve && s.draft;   // gõ số ở ô vừa quay lại cũng là trả lời
      chot();
      if (traLoi) { veCho(); return; }
      s.ve = null;
      sang(huong);
      moCauHoi();
    }

    // Lệnh kế tiếp cần gửi, mỗi lúc một lệnh; null khi đang chờ trả lời hay hết việc. Số chờ hỏi không chặn ai.
    function pump() {
      if (s.outbox.some(x => x.state === 'sent' || x.state === 'unsure')) return null;
      const c = s.outbox.find(x => x.state === 'wait');
      if (!c) return null;
      c.state = 'sent';
      return goi(c);
    }

    // Lệnh trước đổi Thành tiền của dòng: số người khác không đụng thì lệnh sau của cùng người dời theo.
    function doiCounted(c, doi) {
      const o = `${c.addr.row}|counted`, truoc = c.saw?.counted;
      if (truoc === undefined || !doi.has(o)) return;
      for (const x of [...s.outbox, s.draft]) if (x && x.addr.row === c.addr.row && x.saw?.counted === truoc) x.saw = { ...x.saw, counted: doi.get(o) };
    }
    // Bản sổ mới về: số đang chờ hỏi còn hỏi được không.
    function soatCho(c, conHang) {
      if (!conHang.includes(c.addr.row)) { boLenh(c); chuaLuu(c, 'conflict', 'ROW_GONE'); return; }
      if (s.outbox.some(x => x !== c && x.op !== 'add' && khoa(x.addr) === khoa(c.addr))) return;   // lệnh trước ở ô này chưa xong
      const co = soTrongSo(c.addr);
      if (co === c.value) { boLenh(c); ketThuc(c, 'same'); }
      else if (co !== giaTri(c.saw)) { boLenh(c); chuaLuu(c, 'conflict', 'CELL_CHANGED'); }
    }

    const on = {
      digit(chu) {
        if (s.dialog || !nhanSo(s.active)) { s.loose += chu; return; }
        if (s.draft?.khay) traKhay();   // vừa đặt số từ khay rồi gõ thẳng
        s.tuMay = false;
        s.draft ??= { addr: s.active, saw: daThay(s.active), text: '' };
        s.draft.khay = false;
        s.draft.text += chu;
      },
      // Ô nhập đã mở (xóa bớt, gõ đè, ô ngày): cả chữ đang có trong ô, số đã chuẩn hóa.
      input(text) {
        if (s.dialog || !s.active || s.active.row === DUNG || s.active.col === 'other') { s.loose = text; return; }
        s.tuMay = false;
        s.draft = { ...s.draft ?? { addr: s.active, saw: daThay(s.active) }, text, khay: false };
      },
      enter() {
        // Enter ở ô đang chờ là mở ô để sửa, không phải đồng ý.
        if (!s.dialog && !s.draft && s.active && choHoi(s.active)) { catKhay(); return; }
        di(1);
      },
      down() {
        if (policy.arrows === 'ignore' && s.draft) return;
        di(1);
      },
      up() {
        if (policy.arrows === 'ignore' && s.draft) return;
        di(-1);
      },
      // o null: bấm ra ngoài bảng, không phải chọn ô.
      click(o) {
        catKhay();
        if (!o || choHoi(o)) {
          if (s.draft?.khay) traKhay();
          const vuaGo = Boolean(s.draft?.text);
          chot(true);
          s.dialog = false;
          if (!o) { s.active = null; s.ve = null; return; }
          // Quay lại một số chờ không phải chọn chỗ chép mới. Rời ô vừa gõ bằng chuột thì chỗ chép là ô kế của nó, như đã Enter.
          if (!s.ve) {
            if (vuaGo) sang(1);
            s.ve = { active: s.active, moc: s.moc, tuMay: s.tuMay, huong: s.huong };
          }
          s.active = o;
          s.tuMay = false;
          moCauHoi();
          return;
        }
        const theo = s.draft?.khay ? traKhay() : s.cho?.[0];
        chot(true);
        s.dialog = false;
        s.cho = null;
        s.ve = null;
        chonO(o);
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
        if (dongY) c.state = 'wait';
        else { boLenh(c); ketThuc(c, 'dropped', 'DECLINED'); }
        veCho();
      },
      esc() {
        if (!s.draft && !s.loose && !s.dialog) { veCho(); return; }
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
        chot(true);
        s.cho = null;
        s.ve = null;
        if (!s.active || khoa(s.active) !== khoa(o)) chonO(o);   // dán ở ô đã chọn từ trước thì mốc vẫn là lúc chọn
        s.tuMay = false;
        let at = o;
        for (const value of values) {
          if (!at) s.cho ??= [];
          if (value !== '') {
            if (nhanSo(at) && soTien(value)) xep(at, 'set', daThay(at), value, 'paste');
            else vaoKhay(value);
          }
          if (nhanSo(at)) at = duoi(at);
        }
      },
      add(row, value) { xep({ row, col: 'other' }, 'add', undefined, value, 'type'); },   // cộng một khoản: không đè số nào
      // r.cells: các ô đổi vì chính lệnh này (gồm Thành tiền của dòng sổ gốc).
      reply(id, r) {
        const c = s.outbox.find(x => x.id === id);
        if (!c || c.state === 'wait' || c.state === 'ask') return;   // lệnh đã có kết quả, hay chưa đi
        if (r.lost) { c.state = 'unsure'; return; }
        boLenh(c);
        if (r.ok || r.code === 'NO_CHANGE') {
          ketThuc(c, r.ok ? 'saved' : 'same');
          if (r.ok) s.saved.add(id);
          if (c.op !== 'add') goCau(c);
          const doi = new Map(r.cells ?? []);
          doiCounted(c, doi);
          // Bản sổ mới hơn đã tới trước câu trả lời này thì nó đã gồm lượt ghi, có khi cả số người khác ghi sau: không đè lại.
          if (r.version > s.so.version) {
            s.so.version = r.version;
            if (c.op !== 'add') s.so.cells.set(khoa(c.addr), c.value);
            for (const [o, value] of doi) s.so.cells.set(o, value);
          }
          return;
        }
        const code = r.code ?? 'CELL_CHANGED';
        chuaLuu(c, code === 'CELL_CHANGED' ? 'conflict' : 'refused', code);
        const caHang = policy.conflict === 'queue';
        const cungO = x => c.op !== 'add' && x.op !== 'add' && khoa(x.addr) === khoa(c.addr);
        for (const x of s.outbox.filter(x => cungO(x) || (caHang && x.state !== 'ask'))) {
          boLenh(x);
          chuaLuu(x, 'dropped', caHang ? 'QUEUE_STOPPED' : 'CELL_STOPPED');
        }
      },
      // Chưa rõ kết quả: gửi lại đúng lệnh cũ, cùng id.
      retry() {
        const c = s.outbox.find(x => x.state === 'unsure');
        if (!c) return null;
        c.state = 'sent';
        return goi(c);
      },
      // moiOrder: các chuyến đang hiện trên màn, đúng thứ tự. conHang: các dòng còn trong sổ, kể cả đang không hiện.
      snapshot(v, moiCells, moiOrder, conHang = moiOrder) {
        if (v < s.so.version) return;
        s.so = { version: v, cells: new Map(moiCells) };
        s.order = [...moiOrder];
        xet();
        for (const c of s.outbox.filter(x => x.state === 'ask')) soatCho(c, conHang);
      },
      // Người dùng bấm ×.
      dismiss(cau) {
        s.notices = s.notices.filter(x => x !== cau);
        if (s.cho) s.cho = s.cho.filter(x => x !== cau);
      },
    };
    return { s, on, pump, shown };
  }

  return { tao, DUNG, POLICY, LY_DO };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7LoiNhap;
