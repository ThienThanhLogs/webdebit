/* Chạy bóng lõi nhập liệu (NHAP-LIEU-01 chặng 2): nghe cùng sự kiện như đường cũ, đưa vào lõi (so-khach-v7-loi-nhap.js), so lệnh lõi định
   gửi với lệnh đường cũ gửi thật, chỉ đếm theo loại lệch. Không gửi gì, không đặt con trỏ, không chặn sự kiện, không in hay lưu gì.
   Mặc định tắt. Bật bằng tham số trang loi-bong=arrows:…,secondMove:… (đủ hai khóa do người gọi chọn). */
/* global SoKhachV7LoiNhap */
window.SoKhachV7LoiBong = (() => {
  'use strict';
  const tat = { bat: false, gan() {}, veLai() {}, tong: () => null };
  let policy;
  try {
    const chu = new URLSearchParams(window.location.search).get('loi-bong');
    if (!chu) return tat;
    policy = Object.fromEntries(chu.split(',').map(muc => muc.split(':')));
    SoKhachV7LoiNhap.tao({ order: [], cells: [], version: 0, thang: new Map(), session: 'bong', policy, hoi: () => null });   // thiếu khóa hay giá trị lạ thì ném
  } catch { return tat; }

  const dem = { khop: 0, loiThua: 0, cuThua: 0, dungChen: 0, khongSo: 0, loiBong: 0 };
  // Lệnh chưa ghép đôi {o, v}, và số lõi giữ ở khay vì đã dừng: chỉ trong bộ nhớ, tối đa CHO.
  const loiCho = [], cuCho = [], khayDung = [], CHO = 20, khoaDaThay = new Set();
  let loi = null, trang = null, daNap = null, loaiPhi = [], quaTab = false, choDan = null;
  const giu = lam => (...args) => { try { lam(...args); } catch { dem.loiBong += 1; } };   // bóng hỏng không được làm hỏng đường nhập thật

  // ---- So lệnh ----
  function ghep(phia, kia, thua, lenh) {
    const i = kia.findIndex(x => x.o === lenh.o && x.v === lenh.v);
    if (i >= 0) { kia.splice(i, 1); dem.khop += 1; return; }
    phia.push(lenh);
    if (phia.length > CHO) { phia.shift(); dem[thua] += 1; }
  }
  function ghiCu(o, v) {
    const so = v === null || v === undefined || v === '' ? null : String(v);
    // Lệch đã biết (NHAP-LIEU-01 (11)): chuyến chen vào lúc đang gõ thì lõi giữ số ở khay còn đường cũ vẫn ghi. Đếm riêng, không tính là khớp.
    const k = loiCho.some(x => x.o === o && x.v === so) ? -1 : khayDung.indexOf(so);
    if (k >= 0) { khayDung.splice(k, 1); dem.dungChen += 1; return; }
    ghep(cuCho, loiCho, 'cuThua', { o, v: so });
  }
  const ghiLoi = y => { ghep(loiCho, cuCho, 'loiThua', { o: `${y.cell.row.kind}:${y.cell.row.id}|${y.cell.col}`, v: y.value ?? null }); };

  const O_SO_GOC = { unit_price_vnd: 'price', event_date: 'date', domestic_vnd: 'fee:domestic' };
  function lenhCu(duong, b) {
    if (duong === '/api/v7/trips/price') {
      const row = `trip:${b.trip_id}`, o = `${row}|price`, v = b.unit_price_vnd ?? null;
      // Lệnh này mang cả giá lẫn Phí khác: giá y nguyên mà lõi không định ghi giá thì đó là lượt ghi ô khác.
      if (b.other_fee_vnd != null && v === loi.shown({ row, col: 'price' }) && !loiCho.some(x => x.o === o)) dem.khongSo += 1;
      else ghiCu(o, v);
    } else if (duong === '/api/v7/trips/fees/set') {
      const row = b.target.trip_id != null ? `trip:${b.target.trip_id}` : `legacy:${b.target.legacy_row_id}`;
      ghiCu(`${row}|fee:${b.fee_type_id}`, b.amount_vnd);
    } else if (duong === '/api/v7/trips/info') {
      if (b.field === 'event_date') ghiCu(`trip:${b.trip_id}|date`, b.value);
    } else if (duong === '/api/v7/trips/domestic') ghiCu(`trip:${b.trip_id}|fee:domestic`, b.domestic_vnd);
    else if (duong === '/api/v7/legacy/edit') {
      if (O_SO_GOC[b.field]) ghiCu(`legacy:${b.legacy_row_id}|${O_SO_GOC[b.field]}`, b.value);
    } else if (duong.startsWith('/api/v7/trips/fees/')) dem.khongSo += 1;   // thêm, thay, xóa khoản trong khung: lõi chưa nghe khung đó
  }
  const ngheGui = giu((input, init) => {
    if (init?.method !== 'POST' || typeof init.body !== 'string') return;
    const duong = new URL(String(input?.url ?? input), window.location.href).pathname;
    if (!duong.startsWith('/api/v7/')) return;
    const body = JSON.parse(init.body);
    if (!loi || !body.idempotency_key || khoaDaThay.has(body.idempotency_key)) return;   // Thử lại cùng khóa vẫn là một lệnh
    khoaDaThay.add(body.idempotency_key);
    lenhCu(duong, body);
  });
  // Bọc lúc nạp file, trước khi so-khach-v7-ui.js tạo api: api giữ lấy `fetch` ở lúc tạo. Chỉ đọc gói tin, gọi nguyên hàm cũ.
  const goc = window.fetch;
  window.fetch = function (input, init) { ngheGui(input, init); return goc.apply(window, arguments); };

  // ---- Đưa sự kiện vào lõi ----
  const HANG = /^(trip|legacy)-\d+$/;
  function oCua(el) {
    const hit = el?.closest?.('.info-edit, td');
    if (!hit || !trang.root.contains(hit)) return null;
    if (hit.matches('td.unit-total')) return { row: SoKhachV7LoiNhap.DUNG, col: 'price' };
    const row = hit.closest('tr[data-row]')?.dataset.row;
    if (!HANG.test(row)) return null;
    const col = hit.dataset.field === 'unit_price_vnd' ? 'price' : hit.matches('.info-edit[data-field="event_date"]') ? 'date'
      : hit.matches('td.fee.own[data-fee-type]') ? `fee:${hit.dataset.feeType}` : hit.matches('td.fee') ? 'other' : null;
    return col && { row: row.replace('-', ':'), col };
  }
  const dangGo = el => !!el?.matches?.('input, textarea, select');

  // Sổ trang đang giữ (kể cả số đã vá lên màn) và thứ tự dòng đang hiện.
  function dongBo(ep = false) {
    const data = trang.snapshot();
    if (!data || !ep && data === daNap) return;
    daNap = data;
    const cells = new Map();
    const dat = (row, col, v) => { if (v !== null && v !== undefined) cells.set(`${row}|${col}`, String(v)); };
    const phi = (row, lines) => {
      const theoLoai = new Map();
      for (const line of lines ?? []) theoLoai.set(line.fee_type_id, (theoLoai.get(line.fee_type_id) ?? 0n) + BigInt(line.amount_vnd));
      for (const [type, v] of theoLoai) dat(row, `fee:${type}`, v);
    };
    for (const trip of data.trips ?? []) {
      const row = `trip:${trip.id}`;
      dat(row, 'price', trip.unit_price_vnd); dat(row, 'date', trip.event_date); dat(row, 'fee:domestic', trip.domestic_vnd); phi(row, trip.fee_lines);
    }
    for (const old of data.legacy_rows ?? []) {
      const row = `legacy:${old.id}`, cur = old.current ?? {};
      dat(row, 'price', cur.unit_price_vnd); dat(row, 'date', cur.event_date); dat(row, 'fee:domestic', old.domestic_vnd);
      dat(row, 'counted', cur.counted_vnd); phi(row, old.fee_lines);
    }
    const order = new Set([...trang.root.querySelectorAll('tr[data-row]')].map(tr => tr.dataset.row).filter(row => HANG.test(row)));
    // Tháng của mọi dòng còn trong sổ, kể cả đang không hiện: đổi tháng trên màn không phải là chuyến bị xóa.
    const thang = new Map([...(data.trips ?? []).filter(x => !x.deleted).map(x => [`trip:${x.id}`, String(x.month).slice(0, 7)]),
      ...(data.legacy_rows ?? []).filter(x => !x.current?.deleted).map(x => [`legacy:${x.id}`, String(x.current?.month ?? x.month).slice(0, 7)])]);
    loi.on.snapshot(data.version, cells, [...order].map(row => row.replace('-', ':')), { thang });
  }

  // Số nào phải hỏi tại ô: đúng các hàm đường cũ đang dùng (SoKhachV7GiaLa, feeClear, feeAsk). Dòng phí lẻ (đường cũ hỏi mọi giá) là hàm riêng trong
  // so-khach-v7-gia-cho-ui.js, chưa mở ra ngoài nên ở đó lõi chưa hỏi.
  function hoi(y) {
    const { kind, id } = y.cell.row, col = y.cell.col;
    if (col === 'price') return y.value !== null && SoKhachV7GiaLa.oddAt(trang.snapshot(), kind, id, y.value) ? 'PRICE_ODD' : null;
    if (!col.startsWith('fee:')) return null;
    const dich = `${kind}:${id}`, type = col.slice(4), tinhLai = type !== 'domestic' && trang.feeTarget(dich)?.countedDiffers;
    if (y.value === null) return trang.feeClear(dich, type) ? (tinhLai ? 'COUNTED_CHANGES' : 'FEE_CLEAR') : null;
    return tinhLai && trang.feeAsk(dich, type, BigInt(y.value)) ? 'COUNTED_CHANGES' : null;
  }

  // Chữ trong ô → số chuẩn hóa theo đúng hàm đọc của đường cũ; chưa đọc được thì giữ nguyên chữ.
  function chuanHoa(col, raw) {
    const chu = raw.trim(), model = trang.model;
    if (!chu) return '';
    try {
      if (col === 'date') return model.parseCellEdit('event_date', chu);
      if (col === 'price') return String(model.parseVnd(chu));
      const type = col.slice(4);
      return String(model.parseFeeInput(chu, type === 'domestic' ? 'domestic' : model.feeSign(loaiPhi.find(x => String(x.id) === type))));
    } catch { return chu; }
  }

  // Lõi đưa lệnh ra thì ghi nhận rồi coi như đã lưu. Không giữ kết quả hay câu báo của lõi.
  function rut() {
    for (let y = loi.pump(); y; y = loi.pump()) { ghiLoi(y); loi.on.reply(y.id, { ok: true, version: loi.s.so.version }); }
    // Lấy số ra khỏi khay của lõi ngay: đường cũ đã tự ghi số đó, lần bấm chọn ô sau không được đặt nó thêm lần nữa.
    for (const cau of [...loi.s.notices]) {
      // Số có `tu` là của chuyến đã xóa hay chuyển: không phải số đang dừng vì chuyến chen.
      if (cau.kind === 'chua-vao-o' && !cau.tu && loi.s.cho) { khayDung.push(cau.value); if (khayDung.length > CHO) khayDung.shift(); }
      loi.on.dismiss(cau.id);
    }
    loi.s.results.clear(); loi.s.saved.clear();
  }
  // Đang dừng mà số gõ dở chưa thành mục ở khay: cho vào khay trước, kẻo cú bấm chọn ô đặt nó vào ô mới.
  function chotKhay() { if (loi.s.cho && loi.s.loose) { loi.on.click(null); rut(); } }

  function phim(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    quaTab = e.key === 'Tab';
    if (!oCua(e.target)) return;
    if (/^\d$/.test(e.key)) { if (!dangGo(e.target)) loi.on.digit(e.key); }   // đang gõ trong ô mở thì sự kiện input lo
    else if (e.key === 'Enter') { if (dangGo(e.target) || loi.s.draft) loi.on.enter(); }   // Enter ở ô đóng là mở ô, không đi đâu
    else if (e.key === 'ArrowDown') loi.on.down();
    else if (e.key === 'ArrowUp') loi.on.up();
    else if (e.key === 'Escape') loi.on.esc();
    // Delete ở ô đang có số chờ là bỏ số đó.
    else if ((e.key === 'Delete' || e.key === 'Backspace') && e.target.matches('.price-held, .fee-held')) loi.on.answer(false);
  }
  function chu(e) {
    const o = oCua(e.target);
    if (o && dangGo(e.target)) loi.on.input(chuanHoa(o.col, e.target.value));
  }
  function bam(e) {
    if (e.button !== 0 || e.target.closest?.('.price-ask')) return;   // bấm trong câu hỏi không phải chọn ô
    const o = oCua(e.target), mo = loi.s.draft?.addr;
    if (o && mo && o.row === mo.row && o.col === mo.col) return;   // bấm lại trong chính ô đang gõ
    chotKhay();
    loi.on.click(o);
  }
  function toi(e) { if (quaTab) { quaTab = false; chotKhay(); loi.on.click(oCua(e.target)); } }
  // Nút của câu hỏi cạnh ô. Nút bên trái ở ô giá là "Sửa lại" (số vẫn chờ), ở ô phí là bỏ.
  function traLoi(e) {
    const nut = e.target.closest?.('.price-ask button');
    if (!nut) return;
    if (nut.matches('.price-yes')) loi.on.answer(true);
    else if (loi.s.active?.col !== 'price') loi.on.answer(false);
  }
  function dan(e) {
    const o = oCua(e.target);
    if (!o || dangGo(e.target)) return;
    const text = e.clipboardData?.getData('text/plain') ?? '';
    choDan = text.includes('\t') ? null : { o, values: text.replace(/\s+$/, '').split(/\r?\n/).map(dong => chuanHoa(o.col, dong)) };
    if (!choDan) dem.khongSo += 1;   // dán nhiều cột (ghép theo container) lõi chưa làm
  }
  function ghiDan(e) {
    if (!choDan || !e.target.closest?.('.paste-write')) return;
    loi.on.paste(choDan.o, choDan.values);
    choDan = null;
  }

  function gan(nguon) {
    if (loi) return;
    trang = nguon;
    loi = SoKhachV7LoiNhap.tao({ order: [], cells: [], version: 0, thang: new Map(), session: 'bong', policy, hoi });
    // Pha capture ở window: chạy trước đường cũ, lúc ô và con trỏ chưa bị đổi.
    for (const [loai, lam] of [['keydown', phim], ['input', chu], ['pointerdown', bam], ['focusin', toi], ['paste', dan], ['click', ghiDan], ['click', traLoi]]) {
      window.addEventListener(loai, giu(e => { dongBo(); lam(e); rut(); }), true);
    }
  }
  const veLai = types => { if (loi) { loaiPhi = types ?? []; dongBo(true); } };

  /** Chỉ số đếm: khớp; cùng ô khác số; cùng số khác ô; lệnh chỉ lõi hay chỉ đường cũ có; lõi dừng vì chuyến chen mà đường cũ vẫn ghi; lệnh không so
   * được; lỗi của chính bóng. */
  function tong() {
    const loiCon = [...loiCho], cuCon = [...cuCho], ra = { ...dem, saiSo: 0, saiO: 0 };
    for (const [loai, giong] of [['saiSo', (a, b) => a.o === b.o], ['saiO', (a, b) => a.v === b.v]]) {
      for (let i = loiCon.length - 1; i >= 0; i -= 1) {
        const j = cuCon.findIndex(b => giong(loiCon[i], b));
        if (j >= 0) { ra[loai] += 1; loiCon.splice(i, 1); cuCon.splice(j, 1); }
      }
    }
    ra.loiThua += loiCon.length;
    ra.cuThua += cuCon.length;
    return ra;
  }

  return { bat: true, gan: giu(gan), veLai: giu(veLai), tong };
})();
