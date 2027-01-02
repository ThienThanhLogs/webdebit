'use strict';
// Đi luồng Sổ khách như người dùng: bàn phím, phiếu thu, dữ liệu thiếu, giữ chỗ cuộn. Mỗi phép kiểm tự mở lại sổ từ đầu nên không phụ thuộc
// thứ tự. Kết quả đọc trên màn (chữ, nút, tiêu điểm) và đối chiếu với sổ giả trong trang; không gửi gì ra ngoài, không đụng tiền thật.
const D = require('./do.js');
const { GOC, HOP, KHOI, CAU_HINH, dat, chup, veXong, lan, ten, dienThoai, doTrangThai } = require('./so-khach-bo-cuc.js');

const NGAN = `${GOC} .dr`, GHI = '[data-act=writepay]', MO = `${GOC} [data-act=pay]`;
const f = n => String(Math.abs(n)).replace(/\B(?=(\d{3})+$)/g, '.');
const chu = (page, s) => page.evaluate(q => document.querySelector(q)?.innerText.replace(/\s+/g, ' ').trim() ?? '', s);
/* global rt */
const soPhieu = page => page.evaluate(() => rt.led.recs.length);
/** Số nợ đang hiện ở đầu sổ, đọc từ chữ trên màn. "Khách dư" thì trả số âm. */
const noTrenMan = async page => { const t = await chu(page, `${GOC} .bal`), n = Number((t.match(/\d{1,3}(?:\.\d{3})+|\b\d+\b/g) || ['NaN']).at(-1).replace(/\./g, '')); return /[-−]\s?\d|khách dư/i.test(t) ? -n : n; };
const tieuDiem = page => page.evaluate(D.tieuDiem, { goc: GOC, khoi: KHOI, hop: HOP });
const nhan = async (page, ...phim) => { for (const p of phim) await page.keyboard.press(p); };
const cuonOf = page => page.evaluate(() => document.querySelector('.sk-root .scroller').scrollTop);
/** Bấm nút Ghi phiếu thu đang nhìn thấy (đầu khối phiếu hay bản thu gọn ở dải tháng). */
async function moPhieu(page) {
  const i = await page.evaluate(s => [...document.querySelectorAll(s)].findIndex(e => { if (!e.checkVisibility({ visibilityProperty: true })) return false; const q = e.getBoundingClientRect(), at = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2); return !!at && e.contains(at); }), MO);
  await page.locator(MO).nth(Math.max(0, i)).click(); await page.locator(NGAN).waitFor();
}
async function dien(page, v) {
  if (v.tien != null) await page.locator(`${NGAN} [data-p=amount]`).fill(v.tien);
  if (v.cach) await page.locator(`${NGAN} [data-how="${v.cach}"]`).click();
  if (v.ngay) await page.locator(`${NGAN} [data-p=date]`).fill(v.ngay);
  if (v.note != null) await page.locator(`${NGAN} [data-p=note]`).fill(v.note);
  if (v.anh) await page.locator(`${NGAN} .drop`).click();
}
const xemLai = page => page.locator(`${NGAN} form .pri, form.dr .pri`).first().click();
const oBuoc2 = page => page.locator(`${NGAN} ${GHI}`).isVisible();
/** Mở hộp, điền, bấm Xem lại. */
async function toiXacNhan(page, data, v) { if (data) await dat(page, data); await moPhieu(page); await dien(page, v); await xemLai(page); }
const oHoi = (page, re) => page.evaluate(([s, r]) => { const l = [...document.querySelectorAll(`${s} label`)].find(e => new RegExp(r, 'i').test(e.textContent) && e.querySelector('input[type=checkbox]')); return l ? { chu: l.textContent.replace(/\s+/g, ' ').trim(), bam: l.querySelector('input').checked } : null; }, [NGAN, re]);
/** Câu báo lỗi đang hiện có nổi khỏi chữ phụ quanh nó không: phải là màu ngả đỏ, không phải xám. */
const noiBat = page => page.evaluate(q => [...document.querySelectorAll(q)].filter(e => e.checkVisibility()).every(e => { const [r, g, b] = getComputedStyle(e).color.match(/\d+/g).map(Number); return r - Math.max(g, b) > 60; }), `${NGAN} [role=alert]`);
const bamHoi = (page, re) => page.locator(`${NGAN} label`, { hasText: new RegExp(re, 'i') }).locator('input').click();

/** Bọc một phép kiểm: đi không hết luồng thì tính là hỏng, không bỏ qua; `gay` để bộ tự kiểm không nhận đó là đã bắt được lỗi. `chi`: chỉ chạy các mã này (dùng khi thử cấy lỗi). */
const thuSo = (page, kho, ghi, chi) => async (ma, fn) => {
  if (chi && !chi.includes(ma)) return;
  const o = ten(kho);
  try { await fn((dat, ct, them = {}) => ghi(ma, dat, { o, ct, ...them })); } catch (e) { ghi(ma, false, { o, gay: true, ct: `không đi hết luồng: ${e.message.split('\n')[0].slice(0, 160)}` }); }
};

const MAU = { tien: '123.456.000', cach: 'Cấn trừ', ngay: '17/12', note: 'UNC 9001 trả nốt cước tháng trước', anh: true };

async function phieuThu(page, kho, ghi, { anh, chi } = {}) {
  const thu = thuSo(page, kho, ghi, chi), tien = 123456000, noi = kho.join('x');
  await thu('xac-nhan-truoc', async k => {
    await dat(page, 'vua'); const n = await soPhieu(page); await moPhieu(page); await dien(page, MAU);
    await page.locator(`${NGAN} [data-p=note]`).focus(); await nhan(page, 'Enter');
    k(await soPhieu(page) === n && await oBuoc2(page), 'Enter ở ô nhập phải sang bước xác nhận mà chưa ghi');
    await nhan(page, 'Enter'); k(await soPhieu(page) === n, 'Enter ngay khi vừa sang bước xác nhận đã ghi luôn');
  });
  await thu('no-truoc-sau', async k => {
    await dat(page, 'vua'); const truoc = await noTrenMan(page); await toiXacNhan(page, null, MAU); const t = await chu(page, NGAN), sau = truoc - tien;
    k(t.includes(f(truoc)) && t.includes(f(sau)), `bước xác nhận không có đủ nợ trước (${f(truoc).length} ký tự) và nợ sau`);
    k(await page.evaluate(([s, a, b]) => {
      const w = document.createTreeWalker(document.querySelector(s), NodeFilter.SHOW_TEXT), r = document.createRange(), o = {};
      for (let n = w.nextNode(); n; n = w.nextNode()) for (const x of [a, b]) if (n.data.includes(x)) { r.selectNodeContents(n); o[x] = r.getBoundingClientRect(); }
      return !!o[a] && !!o[b] && Math.abs((o[a].top + o[a].bottom) / 2 - (o[b].top + o[b].bottom) / 2) < 8 && o[a].right < o[b].left;
    }, [NGAN, f(truoc), f(sau)]), 'nợ trước và nợ sau không nằm trên cùng một dòng theo thứ tự trước → sau');
    await page.locator(`${NGAN} ${GHI}`).click(); k(await noTrenMan(page) === sau, 'nợ ở đầu sổ sau khi ghi khác số đã báo trước');
  });
  await thu('bao-toan', async k => {
    await toiXacNhan(page, 'vua', MAU); const t = await chu(page, NGAN);
    for (const x of [f(tien), MAU.cach, MAU.ngay, MAU.note, '1 ảnh']) k(t.includes(x), `bước xác nhận thiếu ${x === f(tien) ? 'số tiền' : `"${x}"`}`);
    await page.locator(`${NGAN} ${GHI}`).click();
    const r = await page.evaluate(() => rt.led.recs.at(-1)); k(r.amount === tien && r.how === MAU.cach && r.date.startsWith(MAU.ngay) && r.note === MAU.note && r.img === 1, 'phiếu đã ghi khác nội dung đã điền');
  });
  await thu('hop-dung-yen', async k => {   // máy tính giữ mép trên, điện thoại giữ mép dưới (chỗ nút Ghi): mắt và ngón tay khỏi tìm lại
    await dat(page, 'kiem-trung'); await moPhieu(page); const mep = () => page.evaluate(([s, duoi]) => Math.round(document.querySelector(s).getBoundingClientRect()[duoi ? 'bottom' : 'top']), [NGAN, dienThoai(kho)]), dau = await mep();
    await dien(page, { tien: 'mười triệu', ngay: '31/02' }); await xemLai(page); const loi = await mep(), cuon = await page.evaluate(s => { const b = document.querySelector(`${s} .bd`); return b.scrollHeight - b.clientHeight; }, NGAN);
    await dien(page, { tien: '90.000.000', ngay: '17/12' }); await xemLai(page); const xacNhan = await mep();
    k(Math.max(Math.abs(loi - dau), Math.abs(xacNhan - dau)) <= 4, `mép hộp ở ${dau}px, khi báo lỗi ${loi}px, khi xác nhận ${xacNhan}px`);
    k(cuon <= 1, `hiện hai câu báo lỗi thì phải cuộn thêm ${cuon}px trong hộp mới thấy đủ`);
  });
  await thu('sua-lai', async k => {
    await toiXacNhan(page, 'vua', MAU); await page.locator(`${NGAN} [data-act=step1]`).click();
    const v = await page.evaluate(s => { const q = x => document.querySelector(`${s} ${x}`); return { tien: q('[data-p=amount]').value, ngay: q('[data-p=date]').value, note: q('[data-p=note]').value, cach: q('[data-how][aria-pressed=true]')?.dataset.how, anh: /1 ảnh/.test(q('.drop').textContent) }; }, NGAN);
    for (const x of Object.keys(MAU)) k(v[x] === MAU[x], `Sửa lại làm mất ${x === 'anh' ? 'ảnh chứng từ' : x === 'note' ? 'ghi chú' : x === 'cach' ? 'hình thức' : x === 'tien' ? 'số tiền' : 'ngày'}`);
  });
  await thu('khong-ghi-doi', async k => { await toiXacNhan(page, 'vua', MAU); const n = await soPhieu(page); await page.locator(`${NGAN} ${GHI}`).dblclick(); const them = await soPhieu(page) - n; k(them === 1, `bấm đúp nút Ghi ra ${them} phiếu`); });

  await thu('hoi-trung', async k => {
    await toiXacNhan(page, 'vua', { tien: '180.000.000', ngay: '19/12', note: 'UNC gửi lại' }); await chup(page, anh, `${noi}-xac-nhan-trung`);
    const n = await soPhieu(page), h = await oHoi(page, 'vẫn ghi');
    k(!!h, 'cùng 180.000.000, cách 2 ngày, mà không hỏi gì'); if (!h) return;
    k(/17\/12/.test(h.chu) && /Thu tiền/i.test(h.chu), 'câu hỏi không nói ngày và hình thức của phiếu đã có'); k(h.chu.includes(await page.evaluate(() => rt.led.recs.find(r => r.amount === 180e6).id)), 'câu hỏi không nói mã của phiếu đã có'); k(!h.bam, 'ô "Vẫn ghi" đã tích sẵn');
    await page.locator(`${NGAN} ${GHI}`).click(); k(await soPhieu(page) === n, 'chưa bấm "Vẫn ghi" mà vẫn ghi');
    k(await page.locator(`${NGAN} [role=alert]`).count() > 0, 'bấm Ghi khi chưa xác nhận mà không nói vì sao'); k(await noiBat(page), 'câu báo lỗi cùng màu với chữ phụ bên cạnh, dễ bỏ qua'); k(await page.evaluate(() => document.activeElement?.matches('input[type=checkbox]')), 'con trỏ không về ô "Vẫn ghi"');
    await bamHoi(page, 'vẫn ghi'); await page.locator(`${NGAN} ${GHI}`).click(); k(await soPhieu(page) === n + 1, 'đã bấm "Vẫn ghi" mà không ghi được');
  });
  await thu('trung-dung-luat', async k => {
    const hoi = async (tienGo, ngay) => { await toiXacNhan(page, 'kiem-trung', { tien: tienGo, ngay }); return oHoi(page, 'vẫn ghi'); };
    k(!await hoi('90.000.001', '16/12'), 'khác số tiền vẫn hỏi'); k(!!await hoi('90.000.000', '18/10'), 'cách đúng 31 ngày, khác tháng, mà không hỏi'); k(!await hoi('90.000.000', '17/10'), 'cách 32 ngày vẫn hỏi');
    const gan = await hoi('90.000.000', '16/12'); k(!!gan && /14\/12/.test(gan.chu), 'nhiều phiếu khớp mà không lấy phiếu gần ngày nhất'); if (!gan) return;
    await bamHoi(page, 'vẫn ghi'); await page.locator(`${NGAN} [data-act=step1]`).click(); await dien(page, { ngay: '02/12' }); await xemLai(page);
    const lai = await oHoi(page, 'vẫn ghi'); k(!!lai && /0?1\/12/.test(lai.chu) && !lai.bam, 'đổi ngày ra phiếu nghi trùng khác mà không hỏi lại');
    const cungSo = await hoi('90.000.000', '16/12'); k(!cungSo.bam, 'mở phiếu mới mà ô "Vẫn ghi" đã tích sẵn'); await bamHoi(page, 'vẫn ghi'); await page.locator(`${NGAN} [data-act=step1]`).click(); await xemLai(page);
    k((await oHoi(page, 'vẫn ghi'))?.bam === false, 'bấm Sửa lại rồi xem lại mà ô "Vẫn ghi" còn tích từ lần trước');
  });
  await thu('hoi-don-vi', async k => {
    for (const [so, vi] of [['180', 'gõ thiếu đơn vị'], ['1.800.000.000', 'trên 1 tỷ']]) {
      await toiXacNhan(page, 'vua', { tien: so, ngay: '19/12' }); const n = await soPhieu(page), h = await oHoi(page, 'đúng số này'); k(!!h && !h.bam, `số tiền ${vi} mà không hỏi "Đúng số này"`); if (!h) continue;
      await page.locator(`${NGAN} ${GHI}`).click(); k(await soPhieu(page) === n, `số tiền ${vi}: chưa xác nhận mà vẫn ghi`); await bamHoi(page, 'đúng số này'); await page.locator(`${NGAN} ${GHI}`).click(); k(await soPhieu(page) === n + 1, 'đã xác nhận mà không ghi được');
    }
    await toiXacNhan(page, 'vua', { tien: '250.000', ngay: '19/12' }); k(!await oHoi(page, 'đúng số này'), 'khoản trả lẻ 250.000 là bình thường mà vẫn hỏi');
    await toiXacNhan(page, 'vua', { tien: '45', ngay: '19/12' }); if (!await oHoi(page, 'đúng số này')) { k(false, 'số tiền 45 đồng mà không hỏi "Đúng số này"'); return; }   // không có ô hỏi thì các bước sau không còn gì để bấm
    await bamHoi(page, 'đúng số này'); await page.locator(`${NGAN} [data-act=step1]`).click(); await dien(page, { tien: '77' }); await xemLai(page); const n = await soPhieu(page), lai = await oHoi(page, 'đúng số này');
    k(!!lai && !lai.bam, 'xác nhận 45 đồng rồi sửa thành 77 đồng mà không hỏi lại'); await page.locator(`${NGAN} ${GHI}`).click(); k(await soPhieu(page) === n, 'lời xác nhận của số cũ làm số mới được ghi luôn');
  });
  await thu('chan-nhap-sai', async k => {
    for (const [v, o, vi] of [[{ tien: '' }, 'amount', 'bỏ trống số tiền'], [{ tien: '0' }, 'amount', 'số tiền 0'], [{ tien: '-5.000.000' }, 'amount', 'số âm'], [{ tien: 'mười triệu' }, 'amount', 'số bằng chữ'], [{ tien: '1.000.000.000.001' }, 'amount', 'trên một nghìn tỷ'], [{ tien: '2000000000000', enter: true }, 'amount', 'trên một nghìn tỷ rồi Enter ngay'], [{ tien: '5000000', ngay: '31/02' }, 'date', 'ngày 31/02'], [{ tien: '5000000', ngay: '20/12' }, 'date', 'ngày sau hôm nay'], [{ tien: '5000000', ngay: 'hôm qua' }, 'date', 'ngày bằng chữ']]) {
      if (v.enter) { await dat(page, 'vua'); await moPhieu(page); await dien(page, v); await nhan(page, 'Enter'); } else await toiXacNhan(page, 'vua', v);   // Enter không rời ô nên số chưa được viết lại
      const s = await page.evaluate(q => ({ buoc2: !!document.querySelector(`${q} [data-act=writepay]`), bao: document.querySelector(`${q} [role=alert]`)?.textContent.trim(), o: document.activeElement?.dataset.p }), NGAN);
      k(!s.buoc2 && !!s.bao && s.o === o, `${vi}: ${s.buoc2 ? 'vẫn cho đi tiếp' : s.bao ? 'con trỏ không về ô sai' : 'không có câu báo'}`);
    }
  });
  await thu('giu-nhap', async k => {
    await dat(page, 'vua'); await moPhieu(page); await dien(page, { tien: '45500000', note: 'Đang gõ dở' }); await nhan(page, 'Escape'); await moPhieu(page);
    k(await page.locator(`${NGAN} [data-p=amount]`).inputValue() === '45.500.000' && await page.locator(`${NGAN} [data-p=note]`).inputValue() === 'Đang gõ dở', 'đóng rồi mở lại thì mất số tiền hoặc ghi chú đã gõ');
    const t = await chu(page, NGAN); k(t.includes('Nháp chưa ghi') && t.includes('Xóa nháp'), 'mở lại không nói đây là nháp chưa ghi, hoặc không có nút Xóa nháp');
  });
  /* Hai chỗ bản thử từng bỏ sót dù đã có quyết định: nợ đổi mà không ai được hỏi. Điện thoại không sửa chuyến (DIEN-THOAI-CHUYEN-01) */
  if (!dienThoai(kho)) await thu('hoi-gia', async k => {
    const gia = () => page.evaluate(() => rt.led.trips.T12.find(t => t.stt === 5).price);
    for (const [go, hoi] of [['0', true], ['38500', true], ['1500000000', true], ['38500000', false]]) {
      await dat(page, 'vua'); const cu = await gia(); await page.locator(`${GOC} tr[data-stt="5"] td[data-k=price]`).click(); await page.keyboard.type(go); await nhan(page, 'Enter');
      if (!hoi) { k(await gia() === Number(go), `giá hợp lý ${f(go)} mà không ghi ngay`); continue; }
      k(await gia() === cu && (await chu(page, `${GOC} .pp`)).includes(`giá ${f(go)} đ`), `gõ ${f(go)} vào ô Đơn giá: ghi luôn, không hỏi lại`); if (await gia() !== cu) continue;
      k(await page.evaluate(() => document.activeElement?.textContent.trim()) === 'Sửa lại', 'tiêu điểm không ở nút an toàn "Sửa lại"');
      await nhan(page, 'Escape'); k(await gia() === cu && await page.evaluate(() => document.activeElement?.value) === go, 'Esc khi đang hỏi thì mất số vừa gõ');
      await nhan(page, 'Enter'); await page.locator(`${GOC} tr[data-stt="6"] td.c-cont`).click(); k((await chu(page, `${GOC} .pp`)).includes(`giá ${f(go)} đ`), 'đang hỏi mà bấm sang ô khác thì mất số vừa gõ');
      await page.locator(`${GOC} .pp button`, { hasText: 'Ghi' }).click(); k(await gia() === Number(go), 'đã trả lời "Ghi" mà không ghi được');
    }
  });
  if (!dienThoai(kho)) await thu('doi-thang', async k => {
    const go = async stt => { await page.locator(`${GOC} tr[data-stt="${stt}"] td[data-k=date]`).click(); await page.keyboard.type('15/11'); await nhan(page, 'Enter'); }, nut = re => page.locator(`${GOC} .pp button`, { hasText: re }).click();
    const xem = () => page.evaluate(() => { const t = rt.led.trips, so = d => d.split('/').reverse().join(''); return { n11: t.T11.length, n12: t.T12.length, ngay: t.T12.find(x => x.stt === 7)?.date, dungCho: t.T11.every((x, i) => !i || so(t.T11[i - 1].date) <= so(x.date)), moiId: new Set(t.T11.map(x => x.stt)).size === t.T11.length, hoi: document.querySelector('.sk-root .pp')?.innerText ?? '', tieu: document.activeElement?.textContent.trim(), trongBang: !!document.activeElement?.closest('.grid tbody') }; });
    await dat(page, 'vua'); const no = await noTrenMan(page), dau = await xem(); await go(7); let s = await xem();
    k(s.n12 === dau.n12 && s.ngay === dau.ngay && /tháng 11/.test(s.hoi), 'gõ ngày 15/11 ở tháng 12: ghi luôn, không hỏi'); if (!/tháng 11/.test(s.hoi)) return;
    k(s.tieu === 'Giữ ngày cũ', 'tiêu điểm không ở nút an toàn "Giữ ngày cũ"'); await page.locator(`${GOC} tr[data-stt="6"] td.c-cont`).click(); k(/tháng 11/.test((await xem()).hoi), 'đang hỏi mà bấm sang ô khác thì câu hỏi mất');
    await nhan(page, 'Escape'); s = await xem(); k(s.ngay === dau.ngay && !s.hoi && s.trongBang, 'Esc không giữ ngày cũ hoặc không trả tiêu điểm về ô');
    await go(7); await nut(/Chuyển sang/); s = await xem(); k(s.n12 === dau.n12 - 1 && s.n11 === dau.n11 + 1 && s.dungCho && s.moiId, 'đã đồng ý mà chuyến không sang đúng chỗ theo ngày ở tháng 11'); k(await noTrenMan(page) === no, 'chuyển tháng làm đổi số nợ'); k(s.trongBang, 'chuyển xong tiêu điểm rơi ra ngoài bảng');
    await page.locator(`${GOC} .toast button`, { hasText: 'Hoàn tác' }).click(); s = await xem(); k(s.n12 === dau.n12 && s.n11 === dau.n11 && s.ngay === dau.ngay, 'Hoàn tác không đưa chuyến về tháng cũ');
    await dat(page, 'canh'); const b = await page.evaluate(() => rt.led.book.find(x => x.dup)), dong = `${GOC} .bk[data-book="${b.id}"]`; await go(b.dup); await nut(/Chuyển sang/); k(!/nghi trùng/i.test(await chu(page, dong)), 'chuyến đã sang tháng khác mà booking còn báo nghi trùng với nó'); await page.locator(`${dong} button`).click();
  });
  if (!dienThoai(kho)) await thu('vat-tung-thang', async k => {
    await dat(page, 'vua'); await page.locator(`${GOC} [data-menu=vat]`).first().click(); await page.locator(`${GOC} .pp [data-vat=price]`).click(); await page.locator(`${GOC} .pp select`).selectOption('T10');
    /* global calc */
    const t = await chu(page, `${GOC} .pp`), doi = await page.evaluate(() => ['T10', 'T11', 'T12'].map(m => { const cu = calc(rt.led, m).gen; return [m.slice(1), cu, cu + rt.led.trips[m].reduce((s, x) => s + Math.round((x.price || 0) * 0.08), 0)]; }));
    for (const [m, a, b] of doi) k(new RegExp(`tháng ${m}\\D+${f(a)}\\D*${f(b)}(?!\\d)`).test(t), `đặt VAT từ tháng 10 mà không nói tháng ${m} đổi từ ${f(a)} sang ${f(b)}`);
    k(t.includes(f(await noTrenMan(page))), 'không có số nợ trước khi đổi');
  });
  if (!dienThoai(kho)) await thu('phi-sai-bao', async k => {
    const luu = `${GOC} .pp [data-act=saveol]`, moPhi = async () => { await dat(page, 'vua'); await page.locator(`${GOC} .grid [data-menu=row]`).first().click(); await page.locator(`${GOC} [data-swap=other]`).click(); };
    const khoan = () => page.evaluate(() => JSON.stringify(rt.led.trips[rt.m][0].ol ?? [])), nhin = () => page.evaluate(q => { const a = document.activeElement; return { mo: !!document.querySelector(q), bao: !!document.querySelector(`${q} [role=alert]`)?.innerText.trim(), oSai: a.matches(`${q} input[aria-invalid=true]`) }; }, `${GOC} .pp`);
    for (const [go, moTa] of [['abc', 'chữ'], ['2000000000000', 'số quá một nghìn tỷ'], ['', 'ghi chú mà không có số'], ['-50000', 'số âm']]) {
      await moPhi(); const cu = await khoan(), n = await page.evaluate(() => rt.form.ol.length - 1), o = p => page.locator(`${GOC} .pp [data-ol="${n}"][data-p=${p}]`);
      await o('note').fill('Ghi chú thử'); await o('v').fill(go); await page.locator(luu).click(); const s = await nhin();
      k(s.mo && s.bao && await khoan() === cu, `phụ phí gõ ${moTa} rồi Lưu: ${s.mo ? 'không có câu báo' : 'hộp đóng lại, khoản đó mất hoặc vào sổ sai'}`); k(!s.mo || s.oSai, `phụ phí gõ ${moTa}: con trỏ không về ô sai`);
      if (s.mo) { await o('v').fill('650000'); await page.locator(luu).click(); k((await khoan()).includes('650000'), 'sửa lại cho đúng rồi mà không lưu được'); }
    }
    await dat(page, 'vua'); await page.locator(`${GOC} [data-menu=adj]`).first().click(); await page.locator(`${GOC} .pp [data-v=amount]`).fill('abc'); const nut = page.locator(`${GOC} .pp [data-act=saveadj]`);
    if (await nut.isEnabled()) await nut.click(); const s = await nhin(); k(s.mo && s.bao && s.oSai, 'điều chỉnh gõ chữ: không nói sai gì, hoặc con trỏ không về ô');
  });
  await thu('huy-ly-do', async k => {
    await dat(page, 'vua'); const n = await soPhieu(page), no = await noTrenMan(page); await page.locator(`${GOC} [data-menu=pay]`).last().click(); await page.locator(`${GOC} [data-act=askvoid]`).click();
    const t = await chu(page, `${GOC} .dlg`); k(t.includes(f(no)), 'hộp hủy phiếu không có số nợ trước → sau'); await page.locator(`${GOC} [data-act=doask]`).click(); const chuaMat = await soPhieu(page) === n; k(chuaMat, 'chưa ghi lý do mà vẫn hủy được'); if (!chuaMat) return;   // phiếu đã mất thì hộp hủy không còn để đi tiếp
    await page.locator(`${GOC} [data-why]`).fill('Khách báo nhầm'); await page.locator(`${GOC} [data-act=doask]`).click(); k(await soPhieu(page) === n - 1, 'có lý do mà không hủy được');
    await toiXacNhan(page, null, { tien: '180.000.000', ngay: '17/12' }); k(!await oHoi(page, 'vẫn ghi'), 'phiếu đã hủy vẫn bị tính là phiếu nghi trùng');
  });
  await thu('huy-dung-phieu', async k => {
    await dat(page, 'kiem-doi'); await page.locator(`${GOC} [data-menu=pay]`).last().click(); await page.locator(`${GOC} [data-act=askvoid]`).click(); k((await chu(page, `${GOC} .dlg`)).includes(await page.evaluate(() => rt.led.recs.find(r => r.note === 'Lần hai').id)), 'hộp hủy không nói mã phiếu, không biết đang hủy phiếu nào'); await page.locator(`${GOC} [data-why]`).fill('Ghi hai lần'); await page.locator(`${GOC} [data-act=doask]`).click();
    const con = await page.evaluate(() => rt.led.recs.filter(r => r.m === 'T12').map(r => r.note)); k(con.length === 1 && con[0] === 'Lần một', `chọn phiếu "Lần hai" để hủy mà còn lại: ${con.join(', ')}`);
  });
}

/** Hộp phiếu thu ở mọi cỡ: nút chính trong màn, nội dung trong hộp, kể cả ghi chú rất dài và khi có câu hỏi. */
async function hopThoai(page, kho, ghi, { anh, chi } = {}) {
  const thu = thuSo(page, kho, ghi, chi), noi = kho.join('x'), phone = dienThoai(kho), dai = 'Khách chuyển khoản hai lần trong ngày, lần một 180 triệu lúc 9 giờ, lần hai 120 triệu lúc 15 giờ, kế toán bên khách hẹn đối chiếu lại vào cuối tháng rồi mới gửi ủy nhiệm chi bản gốc cho mình lưu';
  const nut = async (k, buoc) => { const s = await page.evaluate(q => { const b = document.querySelector(`${q} .pri`); for (let a = b; a; a = a.parentElement) if (getComputedStyle(a).overflowY === 'hidden') a.scrollTop = 0; const r = b?.getBoundingClientRect(), g = document.querySelector('.sk-root').getBoundingClientRect(); return b ? { lo: r.top >= g.top && r.bottom <= g.bottom && b.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)) } : null; }, NGAN); k(!!s?.lo, `${buoc}: nút chính không nằm trong màn`); };
  for (const [ma, v, nhanTen] of [['xac-nhan', { tien: '123.456.000', ngay: '17/12', note: 'UNC 9001 trả nốt cước tháng trước' }, 'ghi chú ngắn'], ['xac-nhan-dai', { tien: '180.000.000', ngay: '19/12', note: dai }, 'ghi chú dài, nghi trùng'], ['xac-nhan-khong-ghi-chu', { tien: '5.000.000', ngay: '19/12' }, 'không ghi chú'], ['xac-nhan-hai-cau', { data: 'kiem-lon', tien: '98.765.432.000', ngay: '19/12', note: dai }, 'nghi trùng và nghi thừa số 0']]) {
    await thu('nut-chinh-thay', async k => {
      await dat(page, v.data || 'vua'); await moPhieu(page); await dien(page, v); await nut(k, 'bước điền'); if (ma === 'xac-nhan') { await chup(page, anh, `${noi}-dien-phieu`); await doTrangThai(page, `${ten(kho)}, bước điền phiếu`, ghi, phone); }
      await xemLai(page); await page.locator(`${NGAN} ${GHI}`).waitFor(); await nut(k, `bước xác nhận, ${nhanTen}`); await chup(page, anh, `${noi}-${ma}`); await doTrangThai(page, `${ten(kho)}, xác nhận phiếu, ${nhanTen}`, ghi, phone);
    });
  }
  await thu('khach-du', async k => {
    await dat(page, 'vua'); const no = await noTrenMan(page); await toiXacNhan(page, null, { tien: String(no + 5000000), ngay: '19/12' }); if (await oHoi(page, 'đúng số này')) await bamHoi(page, 'đúng số này');
    k(/khách dư/i.test(await chu(page, NGAN)), 'bước xác nhận không nói khách dư', { muc: 'BLOCKER' }); await page.locator(`${NGAN} ${GHI}`).click(); const t = await chu(page, `${GOC} .bal`); k(/khách dư/i.test(t) && !/[-−]\s?\d/.test(t), 'đầu sổ ghi "Còn nợ" kèm số âm');
  });
  await thu('bao-da-ghi', async k => {
    await dat(page, 'vua'); const n = await soPhieu(page), no = await noTrenMan(page); await toiXacNhan(page, null, { tien: '12.345.000', ngay: '19/12' }); await page.locator(`${NGAN} ${GHI}`).click();
    const s = await page.evaluate(q => {
      const b = document.querySelector(`${q} .toast`), u = [...(b?.querySelectorAll('button') || [])].find(e => /hủy phiếu/i.test(e.textContent)), r = u?.getBoundingClientRect(), at = r && document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      return { chu: b?.innerText || '', cat: b ? [b, ...b.querySelectorAll('*')].some(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') : true, nut: !!at && (at === u || u.contains(at)) };
    }, GOC);
    k(s.chu.includes(f(no - 12345000)) && !s.cat, 'ghi xong, câu báo bị cắt hoặc thiếu số nợ mới'); k(s.nut, 'ghi xong mà không thấy nút Hủy phiếu vừa ghi'); if (!s.nut) return;
    await page.locator(`${GOC} .toast button`, { hasText: /hủy phiếu/i }).click(); const chuaMat = await soPhieu(page) === n + 1; k(chuaMat, 'bấm một cái là mất phiếu, không hỏi lý do'); if (!chuaMat) return;   // phiếu đã mất thì không có hộp hỏi lý do
    const hop = `${GOC} .dlg`; k((await page.locator(`${hop} [data-why]`).inputValue()).length > 5, 'hộp hủy chưa điền sẵn lý do');
    await page.locator(`${hop} .bad`).click(); k(await soPhieu(page) === n && await noTrenMan(page) === no, 'hủy phiếu vừa ghi không trả lại đủ phiếu và số nợ');
    k(!await page.locator(`${GOC} .toast button`).count(), 'hủy phiếu xong lại có nút lấy lại một chạm');
  });
  await thu('trong-hop', async () => {   // menu và ô nổi: mở từng cái, đo như một hộp
    for (const [data, menu] of [['ghichu', 'find'], ['vua', 'vat'], ['vua', 'cols'], ['vua', 'pay'], ['ghichu', 'note'], ['vua', 'row'], ['vua', 'adj']]) {
      await dat(page, data); const n = page.locator(`${GOC} [data-menu=${menu}]`); if (!await n.count() || !await n.first().isVisible()) continue;
      await n.first().click(); if (await page.locator(`${GOC} .pp`).count()) await doTrangThai(page, `${ten(kho)}, mở ${menu}`, ghi, phone);
    }
    for (const data of ['vua', 'kiem-lon']) {   // hộp hủy phiếu hẹp nhất mà phải chứa hai số nợ
      await dat(page, data); await page.locator(`${GOC} [data-menu=pay]`).last().click(); await page.locator(`${GOC} [data-act=askvoid]`).click(); await doTrangThai(page, `${ten(kho)}, hủy phiếu${data === 'vua' ? '' : ', số tiền rất lớn'}`, ghi, phone);
    }
  });
}

async function banPhim(page, kho, ghi, { chi } = {}) {
  const thu = thuSo(page, kho, ghi, chi), oTien = i => page.locator(`${GOC} .grid tbody tr[data-stt]`).nth(i).locator('td.c-total');
  const di = (phim, bat) => async k => {
    await dat(page, 'ba'); await oTien(bat).click(); const toi = await page.evaluate(() => document.querySelectorAll('.sk-root .grid tbody :is(td[data-k],button,input)').length) + 6;
    let truoc = null; for (let i = 0; i < toi; i++) { await nhan(page, phim); const t = await tieuDiem(page), trong = await page.evaluate(() => !!document.activeElement?.closest('.grid tbody')); if (!trong) return k(true); if (t.id === truoc) return k(false, `kẹt ở "${t.ten}" sau ${i} lần bấm ${phim}`); truoc = t.id; }
    k(false, `bấm ${toi} lần ${phim} vẫn chưa ra khỏi bảng 3 dòng`);
  };
  await thu('tab-xuoi', di('Tab', 0)); await thu('tab-nguoc', di('Shift+Tab', 2));
  await thu('esc-ra-bang', async k => { await dat(page, 'dong'); await lan(page, kho, [900]); await page.evaluate(() => { const r = [...document.querySelectorAll('.sk-root .grid tbody tr[data-stt]')].find(e => e.getBoundingClientRect().top > innerHeight * 0.6); r.querySelector('td.c-total').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); }); await page.mouse.up(); await nhan(page, 'Escape', 'Tab'); k(await page.evaluate(() => !document.activeElement?.closest('.grid tbody') && document.activeElement !== document.body), 'Esc rồi Tab vẫn ở trong bảng, phải đi qua cả trăm ô'); });

  const vong = async (k, moTa) => {   // đi trọn một vòng Tab rồi Shift+Tab trong hộp đang mở, so với danh sách nút thật
    const can = await page.evaluate(D.nhanTab, { goc: GOC, hop: HOP }); if (can.length < 2) return k(false, `${moTa}: hộp không có nút nào`);
    await page.evaluate(i => document.querySelectorAll('*')[i].focus(), can[0].i);
    for (const [phim, ds] of [['Tab', [...can.slice(1), can[0]]], ['Shift+Tab', [...can].reverse()]]) for (const c of ds) { await nhan(page, phim); if (await page.evaluate(D.viTri) !== c.i) { const t = await tieuDiem(page); return k(false, `${moTa}: ${phim} phải tới "${c.ten}" mà lại tới "${t.ten}"${t.noi === 'hộp' ? '' : ' ở ngoài hộp'}`); } }
    k(true);
  };
  await thu('tab-trong-hop', async k => {
    await dat(page, 'vua'); await moPhieu(page); await vong(k, 'điền phiếu'); await dien(page, { tien: '180.000.000', ngay: '19/12' }); await xemLai(page); await vong(k, 'xác nhận phiếu');
    await dat(page, 'vua'); await page.locator(`${GOC} [data-menu=pay]`).last().click(); await page.locator(`${GOC} [data-act=askvoid]`).click(); await vong(k, 'hủy phiếu');
    for (const m of ['vat', 'cols', 'find']) { await dat(page, 'vua'); await page.locator(`${GOC} [data-menu=${m}]`).first().click(); await vong(k, `ô nổi ${m}`); }
    for (const [o, go, moTa] of [['price', '0', 'câu hỏi giá'], ['date', '15/11', 'câu hỏi chuyển tháng']]) { await dat(page, 'vua'); await page.locator(`${GOC} tr[data-stt="5"] td[data-k=${o}]`).click(); await page.keyboard.type(go); await nhan(page, 'Enter'); await vong(k, moTa); }
  });
  await thu('tra-tieu-diem', async k => {
    for (const s of ['[data-menu=find]', '[data-menu=year]', '[data-menu=more]', '[data-menu=vat]', '[data-menu=cols]', '[data-menu=pay]', '[data-menu=note]', '[data-act=pay]', '.grid [data-menu=row]']) {
      await dat(page, 'vua'); const n = page.locator(`${GOC} ${s}:visible`).first(); if (!await n.count()) { k(false, `không thấy nút ${s}`); continue; }
      await n.focus(); await nhan(page, 'Enter'); const mo = await page.locator(`${GOC} :is(${HOP})`).count(); await nhan(page, 'Escape');
      k(mo > 0 && !await page.locator(`${GOC} :is(${HOP})`).count() && await page.evaluate(q => document.activeElement?.matches(q), `${GOC} ${s}`), `${s}: ${mo ? 'Esc không đóng hoặc không trả tiêu điểm về nút' : 'Enter không mở'}`);
    }
  });
  await thu('menu-tab', async k => { for (const m of ['more', 'year', 'pay']) { await dat(page, 'vua'); await page.locator(`${GOC} [data-menu=${m}]`).first().focus(); await nhan(page, 'Enter', 'Tab'); const s = await page.evaluate(() => ({ mo: !!document.querySelector('.sk-root .pp'), trong: !!document.activeElement?.closest('.pp'), body: document.activeElement === document.body })); k(!(s.mo && !s.trong) && !s.body, `menu ${m}: Tab ra ngoài mà menu còn mở`); } });
  await thu('vien-tieu-diem', async k => {
    await dat(page, 'dong'); await lan(page, kho, [900]); await page.locator(`${GOC} [data-menu=find]`).focus();
    const xau = new Set(); for (let i = 0; i < 34; i++) { await nhan(page, 'Tab'); const t = await tieuDiem(page); if (!t.vien || t.che) xau.add(`${t.noi}, "${t.ten}": ${t.vien ? 'bị khối khác đè' : 'không có viền'}`); }
    if (!xau.size) k(true); for (const x of xau) k(false, x);
  });
  await thu('xong-con-cho', async k => {
    const bam = async s => { await page.locator(s).first().focus(); await nhan(page, 'Enter'); }, con = async (q, moTa) => { const t = await page.evaluate(x => ({ dung: !!document.activeElement?.matches(x), roi: document.activeElement === document.body }), q); k(t.dung, `${moTa}: tiêu điểm ${t.roi ? 'rơi về đầu trang' : 'sang chỗ không liên quan'}`); };
    await dat(page, 'vua'); await page.locator(`${GOC} [data-menu=pay]`).last().focus(); await nhan(page, 'Enter'); await bam(`${GOC} [data-act=askvoid]`); await page.locator(`${GOC} [data-why]`).fill('Khách báo nhầm'); await bam(`${GOC} [data-act=doask]`); await con(MO, 'hủy phiếu');
    await dat(page, 'vua'); await bam(`${GOC} .grid [data-menu=row]`); await bam(`${GOC} .pp .mi.dg`); await bam(`${GOC} [data-act=doask]`); await con(`${GOC} .grid tbody tr:first-child td[data-k]`, 'xóa chuyến đầu');
    await bam(`${GOC} .toast button, .holder .toast button`); await con(`${GOC} :is(button,td[data-k])`, 'Hoàn tác');
    await dat(page, 'canh'); const n = await page.locator(`${GOC} [data-act=bookyes]`).count(); for (let i = 0; i < n; i++) { await bam(`${GOC} [data-act=bookyes]`); await con(i < n - 1 ? `${GOC} [data-act=bookyes]` : `${GOC} td[data-k=price]`, `duyệt booking ${i + 1}/${n}`); }
    k(n > 0, 'sổ thử không còn booking chờ duyệt để đo');
  });
  await thu('cuon-giu-o-noi', async k => {
    const cuon = async () => { await page.evaluate(() => { document.querySelector('.sk-root .scroller').scrollTop += 120; }); await veXong(page); };
    await dat(page, 'vua'); await page.locator(`${GOC} .grid [data-menu=row]`).first().click(); await page.locator(`${GOC} [data-swap=other]`).click(); await page.locator(`${GOC} .pp [data-p=note]`).last().click();
    await page.keyboard.type('cắm điện'); await cuon(); await page.keyboard.type(' 2 ngày'); k(await page.evaluate(() => rt.form.ol.some(x => x.note === 'cắm điện 2 ngày')), 'cuộn bảng khi đang gõ phụ phí thì chữ gõ tiếp bị mất');
    for (const [mo, moTa] of [[async () => { await page.locator(`${GOC} tr[data-stt="5"] td[data-k=price]`).click(); await page.keyboard.type('38500'); await nhan(page, 'Enter'); }, 'câu hỏi đơn vị'], [async () => { await page.locator(`${GOC} .grid [data-menu=row]`).first().focus(); await nhan(page, 'Enter'); }, 'menu của dòng']]) {
      await dat(page, 'vua'); await mo(); await cuon(); k(await page.evaluate(() => !!document.activeElement?.closest('.sk-root .pp')), `${moTa}: cuộn bảng thì tiêu điểm rơi ra ngoài`);
    }
  });
  await thu('o-go-dung-cho', async k => {   // so với tên cột chứ không so với chính ô: ô bị dời thì khung gõ dời theo
    for (const data of ['vua', 'cot']) {
      await dat(page, data); const o = c => page.locator(`${GOC} .grid tbody tr[data-stt]`).nth(1).locator(`td[data-k=${c}]`), cot = await page.evaluate(() => [...document.querySelectorAll('.sk-root .grid tbody tr[data-stt]')][1].querySelectorAll('td.can').values().map(e => e.dataset.k).toArray());
      if (!cot.length) k(false, 'không có ô nào gõ được để đo');
      for (const c of cot) {
        await dat(page, data); await o(c).click();
        const s = await page.evaluate(m => { const i = document.querySelector('.sk-root .edit input'), th = document.querySelector(`.sk-root .grid thead th[data-h="${m}"]`), ten = th.innerText.replace(/\s+/g, ' ').trim(); if (!i) return { ten }; const a = i.getBoundingClientRect(), b = th.getBoundingClientRect(), r = i.closest('tr').getBoundingClientRect(); return { ten, lech: Math.round(Math.max(Math.abs(a.left - b.left), Math.abs(a.right - b.right), Math.abs(a.top - r.top), Math.abs(a.bottom - r.bottom))) }; }, c);
        k(s.lech <= 2, s.lech == null ? `bấm ô ${s.ten} mà không gõ được` : `khung gõ ô ${s.ten} lệch ${s.lech}px khỏi ô`);
      }
    }
  });
  await thu('nhap-nhanh', async k => {
    await dat(page, 'vua'); const thieu = await page.evaluate(() => rt.led.trips.T12.filter(t => t.price == null).map(t => t.stt)), o = s => page.locator(`${GOC} tr[data-stt="${s}"] td[data-k=price]`);
    await o(thieu[0]).click(); await page.keyboard.type('27800000'); await nhan(page, 'Enter');
    const s = await page.evaluate(() => ({ gia: rt.led.trips.T12.map(t => [t.stt, t.price]), o: rt.edit })); k(s.gia.find(x => x[0] === thieu[0])[1] === 27800000, 'gõ giá rồi Enter mà không lưu'); k(s.o?.stt === thieu[1] && s.o.k === 'price', 'Enter không sang ô thiếu giá kế tiếp');
    await page.keyboard.type('123'); await nhan(page, 'Escape'); k(await page.evaluate(i => rt.led.trips.T12.find(t => t.stt === i).price === null && !rt.edit, thieu[1]), 'Esc không trả lại ô như cũ');
    await o(1).click(); await page.keyboard.type('39000000'); await nhan(page, 'Tab'); const t = await page.evaluate(() => ({ gia: rt.led.trips.T12[0].price, k: rt.cur?.k, stt: rt.cur?.stt })); k(t.gia === 39000000 && t.stt === 1 && t.k !== 'price', 'Tab khi đang gõ không lưu hoặc không sang cột kế');
  });
  await thu('giu-nhap-phi', async k => {
    await dat(page, 'vua'); await page.locator(`${GOC} .grid [data-menu=row]`).first().click(); await page.locator(`${GOC} [data-swap=other]`).click(); const so = page.locator(`${GOC} .pp [data-p=v]`).last(); await so.fill('350.000'); await nhan(page, 'Escape');
    k(await page.locator(`${GOC} .pp`).count() > 0 || await page.locator(`${GOC} .toast`).count() > 0, 'gõ dở khoản phụ phí, bấm Esc thì mất luôn, không báo');
  });
}

/** Những gì phải đứng yên và những gì dữ liệu thiếu phải nói ra. */
async function onDinh(page, kho, ghi, { chi } = {}) {
  const thu = thuSo(page, kho, ghi, chi), phone = dienThoai(kho), cot = async () => (await page.evaluate(D.doMan, CAU_HINH)).cot;
  await thu('giu-cho-cuon', async k => {
    await dat(page, 'dong'); await lan(page, kho, [900]); const a = await cuonOf(page);
    await moPhieu(page); await nhan(page, 'Escape'); const b = await cuonOf(page); k(Math.abs(a - b) <= 1, `mở rồi đóng hộp phiếu làm bảng nhảy ${Math.round(b - a)}px`);
    await moPhieu(page); await dien(page, { tien: '12.345.000', ngay: '19/12' }); await xemLai(page); await page.locator(`${NGAN} ${GHI}`).click(); const c = await cuonOf(page); k(Math.abs(c - b) <= 1, `ghi phiếu xong bảng nhảy ${Math.round(c - b)}px`);
    for (const [s, noi] of [['.grid tfoot button', 'dòng Cộng'], ['.bar button', 'thanh bảng'], ['.grid thead button', 'tên cột']]) {   // khối ghim luôn ở trong màn: tiêu điểm tới đó không được kéo bảng
      await dat(page, 'dong'); await lan(page, kho, [600]); const x = await cuonOf(page); await page.evaluate(q => document.querySelector(q)?.focus(), `${GOC} ${s}`); const y = await cuonOf(page); k(Math.abs(y - x) <= 1, `Tab tới nút ở ${noi} làm bảng nhảy ${Math.round(y - x)}px`);
    }
  });
  await thu('cot-khi-ghi', async k => {
    await dat(page, 'vua'); const a = await cot(); if (!phone) { await page.locator(`${GOC} tr[data-stt="5"] td[data-k=price]`).click(); await page.keyboard.type('46500000'); await nhan(page, 'Tab'); } const b = await cot();
    await moPhieu(page); await dien(page, { tien: '12.345.000', ngay: '19/12' }); await xemLai(page); await page.locator(`${NGAN} ${GHI}`).click(); const c = await cot();
    for (const [x, luc] of [[b, 'gõ giá'], [c, 'ghi phiếu']]) { const doi = Object.keys(a).filter(m => Math.abs((x[m]?.[0] ?? 1e4) - a[m][0]) > 1); k(!doi.length, `${luc} làm cột ${doi.join(', ')} xê dịch`); }
  });
  await thu('khong-khac-0', async k => {
    await dat(page, 'kiem-khong'); const [thieu, bang0] = await page.evaluate(() => [...document.querySelectorAll('.sk-root .grid tbody tr[data-stt]')].slice(0, 2).map(r => { const o = c => r.querySelector(`td.c-${c}`)?.innerText.trim(); return { ca: r.innerText, gia: o('price'), tong: o('total'), phi: [o('stor'), o('health')] }; }));
    k(/thiếu giá/i.test(thieu.ca), 'chuyến chưa có giá không ghi "Thiếu giá"'); k(thieu.tong === '—', 'chuyến chưa có giá mà vẫn hiện thành tiền'); k(!/thiếu giá/i.test(bang0.ca) && bang0.tong === '0', 'chuyến giá 0 hiện như chưa có giá');
    if (bang0.gia != null) k(bang0.gia === '0', 'giá 0 không hiện là 0'); if (bang0.phi[0] != null && bang0.phi[1] != null) k(bang0.phi[0] === '0' && bang0.phi[1] === '—', `phụ phí 0 và phụ phí trống hiện giống nhau: "${bang0.phi.join('" và "')}"`);
  });
  await thu('tam-tinh', async k => {
    await dat(page, 'canh'); k(/tạm tính/i.test(await chu(page, `${GOC} .bal`)), 'đầu sổ không nói tạm tính'); k(/tạm tính/i.test(await chu(page, `${GOC} .month .sum`)), 'tổng kết tháng không nói tạm tính');
    await toiXacNhan(page, null, { tien: '12.345.000', ngay: '19/12' }); k(/tạm tính/i.test(await chu(page, NGAN)), 'bước xác nhận không nói số nợ là tạm tính');
  });
}

module.exports = { thuSo, phieuThu, hopThoai, banPhim, onDinh };
