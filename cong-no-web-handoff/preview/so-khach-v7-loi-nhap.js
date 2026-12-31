/* Lõi nhập liệu Sổ khách (NHAP-LIEU-01 chặng 2, giao thức specs/so-khach-loi-nhap.md). Hàm thuần: nhận sự kiện, giữ con trỏ, số đang gõ, hàng đợi và kết
   quả từng số; không đụng trang, mạng, giờ hay số ngẫu nhiên. Cùng hình dạng taoLoi của scripts/kiem-nhap-lieu/mo-hinh.js để chạy đúng bộ chuỗi đó.
   Tác dụng đọc từ trạng thái: s.active là focus, s.notices là câu báo, s.dialog là câu hỏi; pump() là lệnh cần gửi.
   Ô: { row: 'trip:11' | 'legacy:5', col: 'price' | 'fee:4' | 'line:9' | 'other' | 'date' }. Số tiền là chuỗi đã chuẩn hóa, lõi không tính tiền. */
const SoKhachV7LoiNhap = (() => {
  'use strict';
  const DUNG = 'DUNG';   // ô dừng: đã qua hàng cuối, hay không chắc số kế tiếp của chuyến nào
  const POLICY = { rowInserted: ['stop', 'follow'], conflict: ['cell', 'queue'], arrows: ['ignore', 'commit'], secondMove: ['hold', 'replace'] };
  const khoa = o => `${o.row}|${o.col}`;
  // Ô đứng đó gõ số là số vào luôn. Ô Khác và ô ngày phải mở ra trước.
  const nhanSo = o => !!o && o.row !== DUNG && o.col !== 'other' && o.col !== 'date';
  const soTien = text => /^-?\d+$/.test(text);

  function diaChi(book, { row, col }) {
    const at = row.indexOf(':'), id = row.slice(at + 1);
    return { book, row: { kind: at < 0 ? 'trip' : row.slice(0, at), id: /^\d+$/.test(id) ? Number(id) : id }, col };
  }

  /** policy không có mặc định: mỗi khóa là một câu người dùng chưa trả lời (mục 6 của giao thức). */
  function tao({ order, cells, version, session, policy, book = null }) {
    for (const [name, values] of Object.entries(POLICY)) if (!values.includes(policy?.[name])) throw Error(`policy.${name} phải là ${values.join(' hoặc ')}.`);
    for (const name of Object.keys(policy)) if (!Object.hasOwn(POLICY, name)) throw Error(`policy lạ: ${name}.`);
    if (typeof session !== 'string' || !session) throw Error('Thiếu phiên: id lệnh là <phiên>:<số>.');
    const s = { order: [...order], active: null, draft: null, outbox: [], so: { version, cells: new Map(cells) }, notices: [], loose: '', saved: new Set(), results: new Map(), dialog: false };
    const moiChen = new Set();   // chuyến mới tới từ lần bấm chuột hay dán gần nhất
    let n = 0;

    const cho = o => s.outbox.findLast(c => c.op !== 'add' && khoa(c.addr) === khoa(o));
    const soTrongSo = o => s.so.cells.get(khoa(o)) ?? null;
    // Màn hiện số đang chờ gửi sau cùng của ô, không có thì số trong sổ.
    const shown = o => { const c = cho(o); return c ? c.value : soTrongSo(o); };
    // Số người gõ đang thấy ở ô. Chưa có khoản, chưa có số và '0' là ba thứ khác nhau.
    function thanhDaThay(o, value) {
      if (value === null) return { state: o.col === 'price' || o.col === 'date' ? 'null' : 'missing' };
      return { state: 'value', [o.col === 'date' ? 'text' : 'vnd']: value };
    }
    function daThay(o) {
      const saw = thanhDaThay(o, shown(o)), counted = o.row.startsWith('legacy:') ? s.so.cells.get(`${o.row}|counted`) : null;
      if (counted !== null && counted !== undefined) saw.counted = counted;
      return saw;
    }

    const neu = (kind, addr, value, extra) => s.notices.push({ kind, addr, value, ...extra });
    const ketThuc = (c, result, code) => s.results.set(c.id, code ? { result, code } : { result });
    const chuaLuu = (c, result, code) => { ketThuc(c, result, code); neu('xung-dot', c.addr, c.value, { id: c.id, result, code }); };
    const catKhay = () => { if (s.loose) { neu('chua-vao-o', s.active, s.loose); s.loose = ''; } };

    function xep(addr, op, saw, value, source) {
      n += 1;
      s.outbox.push({ id: `${session}:${n}`, addr, op, saw, value, at: n, source, state: 'wait' });
    }
    function doiNgay(addr, saw, value) {
      const cu = cho(addr);
      // 'replace': lệnh đổi ngày trước chưa đi thì thay nó. Sổ chưa hề đổi nên số đã thấy là số lúc gõ lần đầu.
      if (policy.secondMove === 'replace' && cu?.state === 'wait') {
        s.outbox.splice(s.outbox.indexOf(cu), 1);
        ketThuc(cu, 'dropped', 'REPLACED');
        saw = cu.saw;
      }
      xep(addr, 'move', saw, value, 'type');
    }
    // Số đang gõ rời ô. leaving: rời bằng chuột hay Tab, không phải Enter.
    function chot(leaving = false) {
      const d = s.draft;
      s.draft = null;
      if (!d) return;
      if (d.text === '') {
        if (d.saw.state !== 'value') return;
        // Giữ hành vi hiện nay: phụ phí xóa trắng rồi rời ô thì chờ hỏi tại ô (PHI-ROI-O-01), chưa gửi.
        if (leaving && d.addr.col !== 'price') neu('cho-hoi', d.addr, null);
        else xep(d.addr, d.addr.col.startsWith('line:') ? 'void' : 'clear', d.saw, null, 'type');
      } else if (d.addr.col === 'date') doiNgay(d.addr, d.saw, d.text);
      else if (soTien(d.text)) xep(d.addr, 'set', d.saw, d.text, 'type');
      else neu('xung-dot', d.addr, d.text, { result: 'dropped', code: 'INVALID_AMOUNT' });
    }
    const duoi = o => ({ row: s.order[s.order.indexOf(o.row) + 1] ?? DUNG, col: o.col });
    // Enter, ↓ (huong 1) và ↑ (huong -1).
    function di(huong) {
      if (s.dialog && s.loose) { catKhay(); return; }
      catKhay();
      if (s.dialog) { s.dialog = false; return; }
      chot();
      const o = s.active;
      if (!o) return;
      const at = o.row === DUNG ? s.order.length : s.order.indexOf(o.row);
      if (at < 0) { s.active = { row: DUNG, col: o.col }; return; }   // hàng đang đứng vừa rời sổ: không đoán hàng kế
      let row = s.order[at + huong] ?? (huong > 0 ? DUNG : o.row);
      if (huong > 0 && policy.rowInserted === 'stop' && moiChen.has(row)) {
        neu('dung', { row, col: o.col }, null);
        row = DUNG;
      }
      s.active = { row, col: o.col };
    }

    const goi = c => {
      const y = { id: c.id, cell: diaChi(book, c.addr), op: c.op, value: c.value, at: c.at, source: c.source };
      if (c.saw) y.saw = c.saw;
      return y;
    };
    // Lệnh kế tiếp cần gửi, mỗi lúc một lệnh; null khi đang chờ trả lời hay hết việc.
    function pump() {
      const c = s.outbox[0];
      if (!c || s.outbox.some(x => x.state !== 'wait')) return null;
      c.state = 'sent';
      return goi(c);
    }

    const on = {
      digit(chu) {
        if (s.dialog || !nhanSo(s.active)) { s.loose += chu; return; }   // khay "chưa vào ô nào"
        s.draft ??= { addr: s.active, saw: daThay(s.active), text: '' };
        s.draft.text += chu;
      },
      // Ô nhập đã mở (xóa bớt, gõ đè, ô ngày): cả chữ đang có trong ô, số đã chuẩn hóa.
      input(text) {
        if (s.dialog || !s.active || s.active.row === DUNG || s.active.col === 'other') { s.loose = text; return; }
        s.draft ??= { addr: s.active, saw: daThay(s.active), text: '' };
        s.draft.text = text;
      },
      enter() { di(1); },
      down() {
        if (policy.arrows === 'ignore' && s.draft) return;
        di(1);
      },
      up() {
        if (policy.arrows === 'ignore' && s.draft) return;
        di(-1);
      },
      click(o) { catKhay(); chot(true); s.dialog = false; s.active = o; moiChen.clear(); },
      esc() { s.draft = null; s.loose = ''; s.dialog = false; },
      ask() { s.dialog = true; },
      // Gọi lúc bấm Ghi: số đã thấy chụp ở lúc này. Dòng trống bỏ qua đúng một hàng.
      paste(o, values) {
        catKhay();
        chot(true);
        s.active = o;
        moiChen.clear();
        let at = o;
        for (const value of values) {
          if (value !== '') {
            if (nhanSo(at) && soTien(value)) xep(at, 'set', daThay(at), value, 'paste');
            else neu('chua-vao-o', at, value);
          }
          if (nhanSo(at)) at = duoi(at);
        }
      },
      add(row, value) { xep({ row, col: 'other' }, 'add', undefined, value, 'type'); },   // cộng một khoản: không đè số nào
      reply(id, r) {
        const c = s.outbox.find(x => x.id === id);
        if (!c || c.state === 'wait') return;   // lệnh đã có kết quả, hay chưa đi
        if (r.lost) { c.state = 'unsure'; return; }
        s.outbox.splice(s.outbox.indexOf(c), 1);
        if (r.ok || r.code === 'NO_CHANGE') {
          ketThuc(c, r.ok ? 'saved' : 'same');
          if (r.ok) s.saved.add(id);
          // Bản sổ mới hơn đã tới trước câu trả lời này thì nó đã gồm lượt ghi, có khi cả số người khác ghi sau: không đè lại.
          if (r.version > s.so.version) {
            s.so.version = r.version;
            if (c.op !== 'add') s.so.cells.set(khoa(c.addr), c.value);
          }
          return;
        }
        const code = r.code ?? 'CELL_CHANGED';
        chuaLuu(c, code === 'CELL_CHANGED' ? 'conflict' : 'refused', code);
        const caHang = policy.conflict === 'queue';
        for (const x of s.outbox.filter(x => caHang || c.op !== 'add' && x.op !== 'add' && khoa(x.addr) === khoa(c.addr))) {
          s.outbox.splice(s.outbox.indexOf(x), 1);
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
      snapshot(v, moiCells, moiOrder) {
        if (v < s.so.version) return;
        for (const row of moiOrder) if (!s.order.includes(row)) moiChen.add(row);
        s.so = { version: v, cells: new Map(moiCells) };
        s.order = [...moiOrder];
      },
      dismiss(cau) { s.notices = s.notices.filter(x => x !== cau); },   // người dùng bấm ×
    };
    return { s, on, pump, shown };
  }

  return { tao, DUNG, POLICY };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7LoiNhap;
