'use strict';
// Mở bản thử Sổ khách trong cổng kiểm giao diện, dựng dữ liệu giả, đo bố cục và mật độ. Khai báo ở ./so-khach.js, luồng thao tác ở ./so-khach-luong.js.
//
// Bản thử là một file HTML độc lập có thanh công cụ chỉnh màu bao quanh. `moTrang` giấu thanh đó và cho màn Sổ khách chiếm trọn cửa sổ, nên
// kích thước, phần tử ghim và cuộn đều đúng như trang thật. Kết quả chỉ nói về bản thử, không nói gì về web đang chạy.
const { auditPage } = require('../ui-capture.js');
const { doTrang } = require('../quet-bo-cuc-do.js');
const D = require('./do.js');

const GOC = '.sk-root', DONG = '.sk-root .grid tbody tr[data-stt]', HOP = '.dr,.dlg,.pp';
const KHOI = { 'Menu trái': '.nav', 'Đầu sổ': '.top', 'Dải tháng': '.strip', 'Tổng kết tháng': '.month .sum', 'Phiếu thu': '.month .pays', 'Thanh bảng': '.bar', 'Bảng chuyến': '.grid', 'Hộp thoại': '.dr' };
const CAU_HINH = {
  goc: GOC, hop: HOP, khoi: KHOI, dauCot: { o: '.grid th[data-h]', ten: 'data-h' }, cat: '[data-cut]',
  motDong: ['.bal .big', '.bal small', '.sum dt', '.sum dd', '[data-act=pay]', '.months button', '.pr0 .d', '.pr0 .a', '.bar h3', '.pending-filter', '.pri', '.bt', '.dr h4'],
};
const ten = kho => kho.join('×'), dienThoai = kho => kho[0] <= 520;

/* Số dòng chuyến phải thấy trọn ở sổ 80 chuyến, lúc vừa mở và khi đã cuộn: mục tiêu người dùng đưa ngày 22/12/2026 (docs/ux-tra-cuu.md).
   Dưới mục tiêu là BLOCKER. Muốn nhận mức thấp hơn thì người dùng chốt, rồi ghi vào SAN_DA_CHOT kèm ngày: { '1265×560': { mo: 7, ngay: 'dd/mm/yyyy' } };
   từ mức đó tới mục tiêu là WARNING. Không lấy số của bản đang làm để đặt sàn: như vậy là bản nào cũng tự đạt. */
const NGUONG = { '1265×560': 8, '1280×800': 13, '1440×900': 16, '1920×1080': 22, '390×844': 7 }, SAN_DA_CHOT = {};
const chamDong = (co, luc, thay, san = SAN_DA_CHOT[co]) => { const can = NGUONG[co], nhan = san?.[luc] ?? can; return [thay >= can, { o: co, ct: `thấy ${thay} dòng, mục tiêu ${can}${nhan < can ? `, người dùng nhận từ ${nhan} (${san.ngay})` : ''}`, muc: thay >= nhan ? 'WARNING' : 'BLOCKER' }]; };

const TRANG_THAI = [   // [dữ liệu, tên, tháng]
  ['trong', '0 chuyến, 0 phiếu'], ['ba', '3 chuyến, 1 phiếu'], ['kiem-p0', '16 chuyến, 0 phiếu'], ['kiem-p1', '16 chuyến, 1 phiếu'], ['kiem-p2', '16 chuyến, 2 phiếu'], ['kiem-p3', '16 chuyến, 3 phiếu'],
  ['kiem-p9', '16 chuyến, 9 phiếu'], ['kiem-p20', '16 chuyến, 20 phiếu'], ['dong', '80 chuyến, 3 phiếu'], ['cot', 'nhiều cột'], ['canh', 'thiếu giá, tạm tính'], ['ghichu', 'tên và ghi chú dài'],
  ['kiem-lon', 'số tiền rất lớn'], ['kiem-du', 'khách trả dư'], ['kiem-khong', 'chưa có giá và giá 0'], ['cu', 'tháng cũ trả một phần'],
];
const CHUP = ['trong', 'kiem-p1', 'kiem-p9', 'dong', 'cot', 'ghichu'];   // các trạng thái có ảnh trước / sau

const GIAU = '.pg,.shield,.hl,.tagl,.cut,.sheet{display:none!important}.vw,.pane{padding:0!important}.holder{box-shadow:none!important;margin:0!important}';

/* Chạy trong trang: thêm sổ giả cho các trạng thái bản thử chưa có. Mọi tên và số đều bịa. */
function themDuLieu() {
  /* global CASES, rec */
  const them = (k, make) => { CASES['kiem-' + k] = { name: k, make }; }, goc = () => CASES.vua.make(), cu = () => [rec('T08', 20, 412, 'UNC'), rec('T09', 18, 388.5, 'UNC'), rec('T10', 22, 340, 'UNC')];
  const ghi = ['UNC 1201', 'Tiền mặt tại kho', '', 'UNC 1533 đợt 2', 'Khách chuyển nhầm nội dung, đã gọi xác nhận'];
  const phieu = n => Array.from({ length: n }, (_, i) => rec('T12', 1 + Math.floor(i * 18 / Math.max(1, n - 1)), 21.5 + i * 3.25, ghi[i % 5], i % 7 === 3 ? 'Cấn trừ' : 'Thu tiền', i % 4 ? 0 : 1));
  for (const n of [0, 1, 2, 3, 9, 20]) them('p' + n, () => ({ ...goc(), recs: [...cu(), ...phieu(n)] }));
  them('lon', () => { const l = goc(); for (const m in l.trips) l.trips[m].forEach(t => { if (t.price) t.price *= 1000; }); return { ...l, recs: [rec('T12', 10, 120000, 'UNC 88'), rec('T12', 17, 98765.432)] }; });
  them('du', () => ({ ...goc(), recs: [...cu(), rec('T12', 10, 5000, 'UNC trả trước')] }));
  them('khong', () => { const l = goc(), [a, b, c, d] = l.trips.T12; return { ...l, trips: { T12: [{ ...a, price: null, stor: null, health: null, other: null }, { ...b, price: 0, stor: 0, health: null, other: null }, { ...c, stor: 0 }, d] }, recs: [] }; });
  them('trung', () => ({ ...goc(), recs: [...cu(), rec('T11', 18, 90, 'UNC tháng trước'), rec('T12', 1, 90, 'UNC đầu tháng'), rec('T12', 14, 90, 'UNC giữa tháng'), rec('T12', 16, 55, 'UNC khác')] }));
  them('doi', () => ({ ...goc(), recs: [...cu(), rec('T12', 9, 70, 'Lần một'), rec('T12', 9, 70, 'Lần hai')] }));
}

/** Mở bản thử `url` đúng cỡ. Trả trang đã sẵn sàng, `trang.loi` gom lỗi JavaScript. */
async function moTrang(browser, url, kho, { css, js, cho = 10000 } = {}) {
  const page = await browser.newPage({ viewport: { width: kho[0], height: kho[1] }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', reducedMotion: 'reduce' });
  page.setDefaultTimeout(cho); page.loi = [];   // máy chậm thì chờ lâu, không báo đỏ giả; luồng chạy đúng thì không tốn thêm giây nào
  page.on('pageerror', e => page.loi.push(e.message.split('\n')[0]));
  await page.goto(url); await page.addStyleTag({ content: GIAU }); await page.evaluate(themDuLieu);
  if (css) await page.addStyleTag({ content: css });
  if (js) await page.addScriptTag({ content: js });
  await page.evaluate(s => window.eval(`setView({ size: '${s}', zoom: '1' })`), `${kho[0]}x${kho[1]}`);
  return page;
}
/** Đưa về đầu một trạng thái: sổ mới tinh, chưa cuộn, không hộp nào mở, không còn thông báo của bước trước. */
const dat = (page, data, thang) => page.evaluate(([k, m]) => {
  /* global runs, setView, goMonth */
  delete runs[k]; window.eval('toast = null'); document.activeElement?.blur(); setView({ data: k, zoom: '1' }); if (m) goMonth(m);
}, [data, thang]);
const chup = (page, noi, file) => (noi ? page.screenshot({ path: `${noi}/${file}.png` }) : null);

/** Chờ trang vẽ xong hai khung hình: lúc đó mọi việc trang làm khi cuộn đã xong. Không chờ theo mili giây, vì máy bận thì chờ thiếu. */
const veXong = page => page.evaluate(() => new Promise(xong => { requestAnimationFrame(() => requestAnimationFrame(() => xong())); }));
/** Lăn chuột trong bảng như người dùng, trả số dòng thấy trọn sau mỗi lần (lấy số nhỏ nhất). Bảng chạy rồi dừng hẳn mới đếm: máy bận thì cú
    lăn tới trễ, đếm sớm là ra số của lúc chưa cuộn (đã đỏ giả một lần, 22/12/2026). */
async function lan(page, kho, xa = [900, 350, 17, 300]) {
  await page.mouse.move(kho[0] / 2, kho[1] * 0.75); const ra = [], o = () => page.evaluate(() => document.querySelector('.sk-root .scroller').scrollTop);
  for (const d of xa) {
    const dau = await o(); await page.mouse.wheel(0, d);
    await page.evaluate(truoc => new Promise(xong => {
      const s = document.querySelector('.sk-root .scroller'), han = performance.now() + 3000; let cu = -1, yen = 0;
      const xem = () => { const y = s.scrollTop, het = y + s.clientHeight >= s.scrollHeight - 1; yen = y === cu && (y !== truoc || het) ? yen + 1 : 0; cu = y; if (yen > 2 || performance.now() > han) xong(); else requestAnimationFrame(xem); };
      xem();
    }), dau);
    ra.push(await page.evaluate(D.demDong, { goc: GOC, dong: DONG }));
  }
  return Math.min(...ra);
}
/** Mật độ ở sổ 80 chuyến: số dòng lúc mở, lúc đã cuộn, phần màn bị ghim. */
async function matDo(page, kho) {
  await dat(page, 'dong');
  const mo = await page.evaluate(D.demDong, { goc: GOC, dong: DONG }), cuon = await lan(page, kho);
  return { mo, cuon, ghim: await page.evaluate(D.phanGhim, { goc: GOC, dong: DONG, oMau: `${DONG} .c-cont` }) };
}

/* Chạy trong trang: những số chỉ màn này mới có. */
function doRieng() {
  const r = document.querySelector('.sk-root'), q = s => r.querySelector(s)?.getBoundingClientRect(), t = r.getBoundingClientRect().top;
  // Phiếu nằm thấp nhất trên màn, không phải phiếu cuối trong DOM: danh sách chia cột thì phiếu cuối có thể đứng ở đầu cột phải
  const phieu = [...r.querySelectorAll('.pays .pr0, .pays .pe0')].filter(e => e.checkVisibility()).map(e => e.getBoundingClientRect()).sort((x, y) => y.bottom - x.bottom)[0], nut = q('.pays [data-act=pay]'), thang = q('.month'), khoi = [q('.month .sum'), q('.month .pays')].filter(Boolean);
  const o = r.querySelector('.grid tbody tr[data-stt] td.c-cont'), dong = r.querySelector('.grid tbody tr[data-stt]');
  return {
    bang: q('.grid') ? Math.round(q('.grid').top - t) : null,   // đo chính bảng: thanh bảng có thể dời chỗ khác mà bảng vẫn nhảy
    trenNut: phieu && nut && nut.top >= phieu.bottom - 2 ? Math.round(nut.top - phieu.bottom) : 0,
    duoiKhoi: thang && khoi.length ? Math.round(thang.bottom - Math.max(...khoi.map(k => k.bottom))) : 0,
    lechKhoi: khoi.length === 2 ? Math.round(khoi[1].bottom - khoi[0].bottom) : 0,
    chuBang: o ? Math.min(...[...r.querySelectorAll('.grid tbody td')].slice(0, 60).filter(e => e.textContent.trim()).map(e => parseFloat(getComputedStyle(e).fontSize))) : null,
    caoDong: dong ? Math.round(dong.getBoundingClientRect().height) : null,
    soNo: parseFloat(getComputedStyle(r.querySelector('.bal .big')).fontSize),
    toNhat: Math.max(...[...r.querySelectorAll('*')].filter(e => e.checkVisibility() && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())).map(e => parseFloat(getComputedStyle(e).fontSize))),
  };
}
const CHU_TAT = () => [...document.querySelectorAll('.sk-root :disabled')].map(e => e.textContent.replace(/\s+/g, ' ').trim());

/** Đo và ghi kết quả bố cục của trạng thái đang hiện. */
async function doTrangThai(page, o, ghi, phone) {
  const m = await page.evaluate(D.doMan, CAU_HINH), t = await page.evaluate(doTrang), tat = new Set(await page.evaluate(CHU_TAT));
  // Đang mở hộp thì chỉ soi bên trong hộp trên cùng: so mép của hộp với bảng nằm sau nó là báo động giả.
  const danhDau = bat => page.evaluate(([s, x]) => { const h = [...document.querySelectorAll(s)].filter(e => e.checkVisibility()).at(-1); if (x) h.setAttribute('data-kiem-hop', ''); else h.removeAttribute('data-kiem-hop'); }, [`${GOC} :is(${HOP})`, bat]);
  if (m.hop) await danhDau(true); const a = await auditPage(page, m.hop ? '[data-kiem-hop]' : GOC); if (m.hop) await danhDau(false);
  const nhieu = (ma, ds) => { if (!ds.length) ghi(ma, true); for (const ct of ds) ghi(ma, false, { o, ct }); };
  nhieu('khung-tran', t.muc.filter(x => ['trang-cuon-ngang', 'ngoai-khung', 'dai-bi-cat'].includes(x.loai)).map(x => `${x.loai} ${x.px}px: ${x.el}`));
  nhieu('tien-nguyen', m.tien); nhieu('bi-che', m.che); nhieu('trong-hop', m.ngoaiHop); if (m.hop) nhieu('sat-vien', m.sat);
  nhieu('rot-dong', m.gay);
  nhieu('lech-mep', (a.edges || []).map(e => `mép ${e.side} lệch ${e.d}px: ${e.a.split('[')[0]} và ${e.b.split('[')[0]}`));
  ghi('cuon-long', m.cuon.length < 2 && !m.cuon.some(c => c.long), { o, ct: `vùng cuộn dọc: ${m.cuon.map(c => c.ten).join(', ')}` });
  nhieu('co-chu', a.fonts.filter(f => f.size < 13).map(f => `${f.size}px: "${f.sample[0]}"`));
  ghi('tuong-phan', true);
  for (const c of a.contrast) if (!tat.has(c.text)) ghi('tuong-phan', false, { o, ct: `${c.ratio}:1 "${c.text.slice(0, 30)}" ở ${c.el.split('[')[0]}`, muc: c.ratio < 3 ? 'BLOCKER' : 'WARNING' });
  for (const v of await page.evaluate(D.vungBam, { goc: GOC, hop: HOP, dong: DONG })) {
    const nho = Math.min(v.w, v.h), chinh = /^(pri|pay-new)$/.test(v.lop) || v.ten === 'Ghi phiếu thu', can = v.trongBang ? 24 : phone ? 44 : 32;
    if (nho < can || (chinh && nho < 40)) ghi('vung-bam', false, { o, ct: `${v.w}×${v.h} "${v.ten}"`, muc: nho < 24 || (chinh && nho < 40) ? 'BLOCKER' : 'WARNING' }); else ghi('vung-bam', true);
  }
  return m;
}

/** Bố cục ở mọi trạng thái dữ liệu của một cỡ. Trả các số để so hai bản. */
async function boCuc(page, kho, ghi, { anh, trangThai } = {}) {
  const co = ten(kho), phone = dienThoai(kho), khoi = {}, dau = {};
  for (const [data, nhan, thang] of TRANG_THAI) {
    if (trangThai && !trangThai.includes(data)) continue;
    const o = `${co}, ${nhan}`; await dat(page, data, thang);
    const m = await doTrangThai(page, o, ghi, phone), r = await page.evaluate(doRieng); khoi[data] = m.khoi; dau[data] = r.bang;
    if (m.khoi['Bảng chuyến'] && r.caoDong) ghi('khong-thu-nho', r.chuBang >= 14 && r.caoDong >= (phone ? 44 : 35), { o, ct: `chữ ${r.chuBang}px, dòng ${r.caoDong}px` });
    ghi('khoang-trong', r.trenNut <= 12 && r.duoiKhoi <= 16, { o, ct: `trên nút Ghi phiếu thu ${r.trenNut}px, dưới khối ${r.duoiKhoi}px` });
    ghi('so-no-to', r.soNo >= 24 && r.toNhat <= r.soNo, { o, ct: `số nợ ${r.soNo}px, chữ to nhất màn ${r.toNhat}px` });
    if (CHUP.includes(data)) await chup(page, anh, `${kho.join('x')}-${data}`);
    if (/^(cot|canh|kiem-lon)$/.test(data) && !phone) {   // kéo ngang dở dang rồi kéo hết: không lúc nào được thấy nửa con số (SO-GON-08 mục 31)
      const di = await page.evaluate(() => { const s = document.querySelector('.sk-root .scroller'); return s.scrollWidth - s.clientWidth; });
      for (const x of [37, 140, di].filter(v => v > 1 && v <= di)) {
        await page.evaluate(v => { document.querySelector('.sk-root .scroller').scrollLeft = v; }, x); await veXong(page);
        const k = await page.evaluate(D.doMan, CAU_HINH); if (!k.tien.length) ghi('tien-nguyen', true); for (const ct of k.tien.slice(0, 3)) ghi('tien-nguyen', false, { o: `${o}, kéo ngang ${x}px`, ct });
      }
    }
  }
  const phieu = ['kiem-p0', 'kiem-p1', 'kiem-p2', 'kiem-p3', 'kiem-p9', 'kiem-p20'].map(k => dau[k]).filter(v => v != null);
  if (phieu.length) ghi('bang-dung-yen', Math.max(...phieu) - Math.min(...phieu) <= 48, { o: co, ct: `bảng bắt đầu từ ${Math.min(...phieu)}px tới ${Math.max(...phieu)}px khi có 0 tới 20 phiếu` });
  if (!phone && (!trangThai || trangThai.includes('đổi tháng'))) {
    const cot = []; for (const t of ['T10', 'T11', 'T12']) { await dat(page, 'vua', t); cot.push((await page.evaluate(D.doMan, CAU_HINH)).cot); }
    const lech = Object.fromEntries(['price', 'total'].map(k => { const xs = cot.map(c => c[k]).filter(Boolean).map(([x, w]) => x + w); return [k, xs.length ? Math.max(...xs) - Math.min(...xs) : 0]; }));
    ghi('cot-dung-yen', lech.price <= 16 && lech.total <= 16, { o: co, ct: `mép phải cột Đơn giá lệch ${lech.price}px, Thành tiền ${lech.total}px giữa tháng 10, 11, 12` });
  }
  return { khoi, dau };
}

/** Số dòng thấy được, vùng ghim, và những gì phải còn khi đã cuộn sâu trong bảng. */
async function cuonBang(page, kho, ghi, { anh } = {}) {
  const co = ten(kho), n = await matDo(page, kho);
  await chup(page, anh, `${kho.join('x')}-dong-cuon`);
  if (NGUONG[co]) { ghi('so-dong-mo', ...chamDong(co, 'mo', n.mo)); ghi('so-dong-cuon', ...chamDong(co, 'cuon', n.cuon)); }
  ghi('vung-ghim', n.ghim <= 40, { o: co, ct: `${n.ghim}% chiều cao màn không dành cho dòng chuyến`, muc: n.ghim > 50 ? 'BLOCKER' : 'WARNING' });
  const thay = await page.evaluate(() => {
    const r = document.querySelector('.sk-root'), lo = e => { if (!e || !e.checkVisibility({ visibilityProperty: true })) return false; const q = e.getBoundingClientRect(), at = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2); return !!at && e.contains(at); };
    return { khach: lo(r.querySelector('.cust b')), no: lo(r.querySelector('.bal .big')), thang: lo(r.querySelector('.months .on')), ghi: [...r.querySelectorAll('[data-act=pay]')].some(lo) };
  });
  ghi('ngu-canh', thay.khach && thay.no && thay.thang, { o: co, ct: `mất ${[['khach', 'tên khách'], ['no', 'số nợ'], ['thang', 'tháng đang xem']].filter(([k]) => !thay[k]).map(x => x[1]).join(', ')}` });
  ghi('ghi-phieu-gan', thay.ghi, { o: co, ct: 'phải cuộn ngược lên mới thấy nút Ghi phiếu thu' });
  n.ngang = {};   // bảng rộng hơn khung bao nhiêu, để so với bản trước
  if (!dienThoai(kho)) for (const [data, nhan] of [['vua', 'sổ thường'], ['canh', 'sổ có cột riêng'], ['cot', 'sổ nhiều cột']]) {
    await dat(page, data); n.ngang[nhan] = await page.evaluate(() => { const s = document.querySelector('.sk-root .scroller'); return s.scrollWidth - s.clientWidth; });
  }
  return n;
}

module.exports = { CAU_HINH, GOC, DONG, HOP, KHOI, NGUONG, SAN_DA_CHOT, chamDong, TRANG_THAI, ten, dienThoai, moTrang, dat, chup, veXong, lan, doTrangThai, boCuc, cuonBang };
