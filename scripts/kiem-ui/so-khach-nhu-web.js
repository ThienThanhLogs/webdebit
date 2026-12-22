'use strict';
// Gõ cùng một chuỗi vào bản thử và vào code của web đang chạy, rồi so: ghi số nào, hỏi lại, hay báo lỗi.
//
// Đáp án không viết sẵn mà do chính hàm của web trả ra, trừ một chỗ web lệch quyết định (`leCach` bên dưới): ở đó theo quyết định. Bản thử tự chép lại luật đọc số của web và đã chép sai (22/12/2026: "1.234,567" vào sổ
// thành 1.234.567 đồng, giá 0 ghi luôn không hỏi), còn phép kiểm cũ chỉ thử những chuỗi người viết nghĩ ra nên vẫn xanh. Web đổi luật thì phép
// này đỏ. Luật chỉ máy chủ giữ thì ghi nguồn ngay bên cạnh.
const Web = require('../../cong-no-web-handoff/preview/so-khach-v7-model.js');
const { readVnd } = require('../../cong-no-web-handoff/preview/cong-no-format.js');
const { CHUOI } = require('../o-tien-doi-khang.js');   // chuỗi hiểm có đáp án viết tay theo quyết định; test của file đó giữ cho hàm của web khớp đáp án
const { dat } = require('./so-khach-bo-cuc.js'), { thuSo } = require('./so-khach-luong.js');

const TRAN = 10n ** 12n;   // một nghìn tỷ, máy chủ từ chối số lớn hơn (SOAT-TIEN-01 mục 1, VND_TOO_LARGE)
const HOM_NAY = '2026-12-19', THANG = HOM_NAY.slice(0, 7);   // "hôm nay" cố định của bản thử
const so = (v, hoi) => (v > TRAN || v < -TRAN ? 'lỗi' : `${hoi ? 'hỏi' : 'ghi'} ${v}`);
const web = fn => s => { try { return fn(s); } catch { return 'lỗi'; } };

const TIEN = ['', '0', '00', '45', '38500', '99999', '100000', '999999', '1000000', '38500000', '38.500.000', '38,500,000', ' 38500000 ', '1.234,567', '1,234.567', '12 34 567', '1 2 3', '1 234 567', '1.23.456', '0.123.456', '1.234.56', '007',
  '1,5', '1.5', '45.000.000,50', '12tr', '1,2tr', '650k', '-5000000', '\u22125000000', '+5000000', '5000000đ', '5e6', '999999999', '1000000000', '1000000001', '999999999999', '1000000000000', '1000000000001', 'mười triệu'];
/* Ô phụ phí của web (parseFeeInput) bỏ hết khoảng trắng rồi mới đọc nên "12 34 567" thành 1.234.567. GIA-DON-VI-01 nói mọi ô tiền của Sổ khách chỉ nhận
   nhóm ba đều, quyết định thắng web: khoảng trắng không chia đều nhóm ba thì đáp án là lỗi. Web sửa rồi thì bỏ `leCach`, kết quả không đổi. */
const leCach = s => { const x = s.trim().replace(/^[-+\u2212]\s*/, ''); return /\s/.test(x) && readVnd(x, { space: true }) === null; };
const phi = (dau, trong) => web(s => { if (leCach(s)) throw Error('GIA-DON-VI-01'); const v = Web.parseFeeInput(s, dau, { allowBlank: trong }); return v === null ? 'trống' : so(dau === 'subtract' ? -v : v); });
/* Mỗi loại ô tiền: [tên, sổ giả, đáp án]. Ô giá và phiếu thu không nhận khoảng trắng hay dấu; ô phụ phí nhận khoảng trắng làm dấu ngăn nghìn, cấm số 0. */
const O_TIEN = {
  price: ['Đơn giá', 'vua', web(s => { const v = Web.parseCellEdit('unit_price_vnd', s); return v === '' ? 'trống' : so(BigInt(v), Web.priceDoubt(v)); })],
  stor: ['Lưu bãi', 'vua', phi('positive', true)],
  other: ['Khác', 'vua', phi('positive', true)],
  ocean: ['Cước tàu', 'cot', phi('subtract', true)],
  khoan: ['Khoản phụ phí', 'vua', phi('positive', false)],
  dieuChinh: ['Điều chỉnh tháng', 'vua', web(s => so(Web.parseSignedVnd(s)))],
  phieu: ['Phiếu thu', 'vua', web(s => { const v = Web.parsePositiveVnd(s); return so(v, Web.receiptDoubt(v)); })],
};
/* Nút Giảm nợ / Tăng nợ của bản thử đã mang dấu nên ô điều chỉnh không so chuỗi có dấu. Hàng phụ phí trống là hàng chờ gõ, không phải lỗi. */
const BO = { dieuChinh: s => /^\s*[-+\u2212]/.test(s), khoan: s => !s };

/** Chạy trong trang: gõ từng chuỗi vào một loại ô rồi Enter hoặc bấm nút lưu, đọc kết quả. Mỗi lần gõ bắt đầu từ sổ còn nguyên. */
function goThu([o, chuoi]) {
  /* global rt, draw, startEdit, act */
  const $ = s => document.querySelector(`.sk-root ${s}`), $$ = s => [...document.querySelectorAll(`.sk-root ${s}`)], goc = JSON.stringify(rt.led);
  const go = (e, s) => { e.focus(); e.value = s; e.dispatchEvent(new Event('input', { bubbles: true })); };
  const moi = ve => { Object.assign(rt, { led: JSON.parse(goc), edit: null, cur: null, pop: null, form: null, panel: null, draft: null, ask: null, hold: null, err: '', mark: null, chain: false }); if (ve) draw(); };   // mở ô thì startEdit tự vẽ, khỏi vẽ hai lần
  const chuyen = () => rt.led.trips[rt.m], bao = q => !!$(`${q} [role=alert]`)?.innerText.trim();
  const O = {
    khoan(s) {
      $('.grid [data-menu=row]').click(); $('[data-swap=other]').click(); const cu = (chuyen()[0].ol || []).length; go($$('.pp [data-p=v]').at(-1), s); $('.pp [data-act=saveol]').click();
      if ($('.pp')) return bao('.pp') ? 'lỗi' : 'không lưu mà cũng không báo'; const ol = chuyen()[0].ol || []; return ol.length > cu ? `ghi ${ol.at(-1).v}` : 'bỏ mất mà báo đã lưu';
    },
    dieuChinh(s) {
      $('[data-menu=adj]').click(); go($('.pp [data-v=amount]'), s); const nut = $('.pp [data-act=saveadj]'), tat = nut.disabled; nut.click();
      return $('.pp') ? (tat || bao('.pp') ? 'lỗi' : 'không lưu mà cũng không báo') : `ghi ${-rt.led.adj[rt.m].at(-1).amount}`;
    },
    phieu(s) {
      act.pay(); go($('.dr [data-p=amount]'), s); $('.dr [data-p=amount]').closest('form').requestSubmit(); if (!$('.dr [data-act=writepay]')) return bao('.dr') ? 'lỗi' : 'không đi tiếp mà cũng không báo';
      const hoi = $$('.dr label').some(l => /đúng số này/i.test(l.textContent)); for (const c of $$('.dr [data-ok]').map(e => e.dataset.ok)) $(`.dr [data-ok="${c}"]`).click();
      $('.dr [data-act=writepay]').click(); return `${hoi ? 'hỏi' : 'ghi'} ${rt.led.recs.at(-1).amount}`;
    },
  };
  const oBang = s => {
    const t = chuyen().find(x => x[o] == null && !x.ol?.length && !x.pend && (o !== 'ocean' || x.price != null)) || chuyen()[0], at = { stt: t.stt, k: o };
    startEdit(at); const i = $('.edit input'); if (!i) return 'không mở được ô'; go(i, s); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    if (rt.pop) return `hỏi ${$('.pp h4').innerText.replace(/\D/g, '')}`; if (rt.edit?.stt === at.stt && rt.edit.k === o) return $('.edit input[aria-invalid=true]') ? 'lỗi' : 'kẹt lại mà không báo';
    const v = chuyen().find(x => x.stt === at.stt)[o]; return v == null ? 'trống' : `ghi ${v}`;
  };
  const ra = chuoi.map(s => { moi(!!O[o]); try { return (O[o] || oBang)(s); } catch (e) { return `gãy: ${e.message}`; } }); moi(true); return ra;
}

/** Ô ngày và ô chữ. Ô ngày của bản thử nhận thêm ngày/tháng không năm, hiểu là năm của sổ đang xem. */
const NGAY = ['19/12', '20/12', '1/12', '05/12/2026', '15/11', '15/11/2026', '31/02', 'hôm qua', ''];
const nayWeb = web(s => { const v = Web.parseCellEdit('event_date', /^\d{1,2}\/\d{1,2}$/.test(s) ? `${s}/2026` : s, HOM_NAY); return `${v.startsWith(THANG) ? 'ghi' : 'hỏi'} ${v}`; });
/* Máy chủ: bỏ trống container, hãng tàu của chuyến có container thì INVALID_TRIP_INPUT, riêng shipper được trống (edit_trip_info trong schema V7) */
const chuWeb = o => web(s => { const v = Web.parseCellEdit(o, s); if (!v && o !== 'shipper') throw Error('INVALID_TRIP_INPUT'); return v ? `ghi ${v}` : 'trống'; });
const O_CHU = { date: ['Ngày', NGAY, nayWeb], cont: ['Số container', ['mauu 1000999', 'E11', '51C-123.45', ''], chuWeb('container')], line: ['Hãng tàu', ['  Biển Đông ', ''], chuWeb('carrier')], ship: ['Shipper', ['Vựa Thử', ''], chuWeb('shipper')] };
function goChu([o, chuoi]) {
  const goc = JSON.stringify(rt.led), $ = s => document.querySelector(`.sk-root ${s}`);
  const ra = chuoi.map(s => {
    Object.assign(rt, { led: JSON.parse(goc), edit: null, cur: null, pop: null, form: null, hold: null, err: '' }); const at = { stt: rt.led.trips[rt.m][1].stt, k: o };
    startEdit(at); const i = $('.edit input'); if (!i) return 'không mở được ô'; i.value = s; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const iso = v => (o === 'date' ? v.split('/').reverse().join('-') : v);
    if (rt.pop) return `hỏi ${iso(`${$('.pp .sb').innerText.match(/\d\d\/\d\d$/)}/2026`)}`; if (rt.edit) return $('.edit input[aria-invalid=true]') ? 'lỗi' : 'kẹt lại mà không báo';
    const v = rt.led.trips[rt.m].find(x => x.stt === at.stt)[o]; return v ? `ghi ${iso(v)}` : 'trống';
  });
  Object.assign(rt, { led: JSON.parse(goc), edit: null, cur: null, pop: null, form: null }); draw(); return ra;
}

/** Số viết đúng kiểu, phần lớn bị thêm, bớt hay chèn đầu đúng một ký tự. Lần nào chạy cũng ra đúng dãy đó. Bắt những cách gõ mà người viết
    phép kiểm không nghĩ ra, nhất là chỗ vừa đủ sai: "38.50.000", "038.500", "38.500,000". */
function chuoiLa(n, x = 20261222) {
  const ra = new Set(), la = [...'0159.,+- \u2212đtrke'];
  const r = m => { x = (x + 0x6D2B79F5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % m; };
  while (ra.size < n) {
    const so = [String(r(1000)), ...Array.from({ length: r(5) }, () => String(r(1000)).padStart(3, '0'))].join(['', '.', ',', ' '][r(4)]), cho = r(so.length + 1), k = la[r(la.length)];
    ra.add([so, so.slice(0, cho) + k + so.slice(cho), so.slice(0, cho) + so.slice(cho + 1), k + so][r(4)]);
  }
  return [...ra];
}
/** Hàm đọc số của bản thử so thẳng với hàm của web trên bộ chuỗi hiểm và 3000 chuỗi đó. Phần hỏi lại đã thử ở từng ô nên ở đây tính như ghi. */
async function soHam(page, k) {
  const chuoi = [...CHUOI.map(c => c.go).filter(x => typeof x === 'string'), ...chuoiLa(3000)], o = ['price', 'stor', 'ocean'], ra = await page.evaluate(([ds, ks]) => ds.map(s => ks.map(x => { const m = readNum(x, s); return m.e ? 'lỗi' : m.v == null ? 'trống' : `ghi ${m.v}`; })), [chuoi, o]);   /* global readNum */
  const lech = chuoi.flatMap((s, i) => o.map((x, j) => [x, s, O_TIEN[x][2](s).replace('hỏi', 'ghi'), ra[i][j]])).filter(([, , dung, thay]) => dung !== thay);
  k(!lech.length, `${lech.length} trong ${chuoi.length * o.length} lần đọc chuỗi hiểm và chuỗi ngẫu nhiên lệch đáp án, đầu tiên: ${lech.slice(0, 3).map(([x, s, dung, thay]) => `ô ${O_TIEN[x][0]}, gõ "${s}": đáp án ${dung}, bản thử ${thay}`).join('; ')}`);
}

/** So một loại ô: mỗi chuỗi lệch là một dòng lỗi, nói đáp án là gì và bản thử ra gì. */
async function soMotO(page, ham, [ten, data, luat], ma, chuoi, k) {
  await dat(page, data); const ra = await page.evaluate(ham, [ma, chuoi]);
  chuoi.forEach((s, i) => { const dung = luat(s); k(ra[i] === dung, `ô ${ten}, gõ "${s}": đáp án ${dung}, bản thử ${ra[i]}`); });
}
async function nhuWeb(page, kho, ghi, { chi } = {}) {
  const thu = thuSo(page, kho, ghi, chi);
  await thu('doc-tien-nhu-web', async k => { for (const [ma, o] of Object.entries(O_TIEN)) await soMotO(page, goThu, o, ma, TIEN.filter(s => !BO[ma]?.(s)), k); await soHam(page, k); });
  await thu('doc-chu-nhu-web', async k => { for (const [ma, [ten, chuoi, luat]] of Object.entries(O_CHU)) await soMotO(page, goChu, [ten, 'vua', luat], ma, chuoi, k); });
}

module.exports = { nhuWeb, chuoiLa, O_TIEN, O_CHU, TIEN };
