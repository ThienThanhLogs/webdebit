'use strict';
// Hàm đo của cổng kiểm giao diện, dùng cho mọi màn. Mỗi hàm chạy TRONG trang (page.evaluate) nên phải tự đủ: không dùng biến ngoài hàm.
// Không viết lại cái đã có: cỡ chữ, tương phản, chữ rớt dòng, mép lệch ở scripts/ui-capture.js (auditPage); tràn ngang, nút ngoài khung ở
// scripts/quet-bo-cuc-do.js (doTrang). Test: cong-no-web-handoff/preview/test-kiem-ui-do-browser.js.

/** Số dòng dữ liệu nhìn thấy trọn: ba điểm trên, giữa, dưới của dòng đều lộ ra, không bị khối ghim nào đè. */
function demDong({ goc, dong }) {
  const k = document.querySelector(goc).getBoundingClientRect();
  return [...document.querySelectorAll(dong)].filter(r => {
    const q = r.getBoundingClientRect();
    if (q.height < 8 || q.bottom > k.bottom + 0.5 || q.top < k.top - 0.5) return false;
    const x = q.left + Math.min(q.width / 2, (k.right - k.left) / 2);
    const lo = y => { const at = document.elementFromPoint(x, y); return !!at && r.contains(at); };
    return lo(q.top + 3) && lo(q.top + q.height / 2) && lo(q.bottom - 3);
  }).length;
}

/** Phần trăm chiều cao màn không dành cho dòng dữ liệu, đo dọc theo một cột luôn hiện (`oMau`). Null khi màn không có dòng nào. */
function phanGhim({ goc, dong, oMau }) {
  const k = document.querySelector(goc).getBoundingClientRect(), o = document.querySelector(oMau)?.getBoundingClientRect();
  if (!o) return null;
  let thay = 0;
  for (let y = k.top + 1; y < k.bottom; y += 2) if (document.elementFromPoint(o.left + o.width / 2, y)?.closest(dong)) thay += 2;
  return Math.round((1 - thay / k.height) * 100);
}

/**
 * Đo một trạng thái đang hiện. Khi có hộp thoại hay ô nổi (`hop`) đang mở thì chỉ đo bên trong nó: nền bị phủ là đúng.
 * Trả: tien (số tiền bị cắt, che, gãy dòng), che (chữ bị khối khác đè), ngoaiHop (nội dung lọt ra ngoài hộp), sat (chữ chạm hay tràn viền khung
 * có kẻ trong hộp), gay (nhãn phải một dòng mà rớt),
 * cuon (vùng cuộn dọc), khoi (kích thước, chữ, kiểu chữ từng khối, để so hai bản), cot (vị trí cột).
 */
function doMan({ goc, hop, khoi, motDong, dauCot, cat }) {
  const root = document.querySelector(goc);
  if (!root) return { thieuGoc: true };
  const R = root.getBoundingClientRect(), tron = Math.round;
  const hien = el => el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const trenCung = [...root.querySelectorAll(hop)].filter(hien).at(-1) || null, phamVi = trenCung || root;
  const moTa = el => { const c = typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : ''; return `${el.tagName.toLowerCase()}${c ? '.' + c : ''}`; };
  const cuonDuoc = (el, truc) => { const s = getComputedStyle(el); return truc === 'y' ? /auto|scroll/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1 : /auto|scroll/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 1; };
  const trongCuon = (el, toi) => { for (let a = el; a && a !== toi.parentElement; a = a.parentElement) if (cuonDuoc(a, 'y') || cuonDuoc(a, 'x')) return a; return null; };
  const ra = { tien: [], che: [], ngoaiHop: [], sat: [], gay: [], cuon: [], khoi: {}, cot: {}, hop: !!trenCung };

  const rg = document.createRange();
  // Phần màn còn lại cho `el` sau khi mọi khung cuộn hay khung ẩn phần tràn bọc ngoài đã cắt bớt (thanh cuộn không tính là chỗ đọc được).
  const vungLo = el => {
    const v = { l: R.left, t: R.top, r: R.right, b: R.bottom };
    for (let a = el; a && a !== root.parentElement; a = a.parentElement) {
      const c = getComputedStyle(a); if (c.overflowX === 'visible' && c.overflowY === 'visible') continue;
      const q = a.getBoundingClientRect(), l = q.left + a.clientLeft, t = q.top + a.clientTop;
      v.l = Math.max(v.l, l); v.t = Math.max(v.t, t); v.r = Math.min(v.r, l + a.clientWidth); v.b = Math.min(v.b, t + a.clientHeight);
    }
    return v;
  };
  const dac = el => { const c = getComputedStyle(el), a = c.backgroundColor.match(/[\d.]+/g) || [0, 0, 0, 0]; return (a[3] === undefined ? 1 : Number(a[3])) > 0.5 || c.backgroundImage.includes('url') || /^(IMG|CANVAS|INPUT|SELECT|TEXTAREA)$/.test(el.tagName); };
  // Ba điểm của một đoạn chữ có lộ ra không: 3 là thấy trọn, 0 là khuất hẳn, ở giữa là chỉ thấy một phần. Dò cả chồng phần tử tại điểm đó,
  // vì lớp phủ trong suốt (vùng bấm nới bằng ::after) nằm trên chữ mà không che chữ.
  const lo = (p, q) => {
    const v = vungLo(p), y = (q.top + q.bottom) / 2, xuyen = getComputedStyle(p).pointerEvents === 'none';
    return [q.left + 1, (q.left + q.right) / 2, q.right - 1].filter(x => {
      if (x < v.l || x >= v.r || y < v.t || y >= v.b) return false;
      for (const at of document.elementsFromPoint(x, y)) { if (at === p) return true; if (!at.contains(p) && dac(at)) return false; }
      return xuyen;
    }).length;
  };
  // Ô tự báo đang bị che (`cat`): số thật trong suốt, thay bằng "…". Thiếu một trong hai thì vẫn tính là nửa con số.
  const daBao = p => { const o = cat && p.closest(cat); return !!o && /, 0\)$/.test(getComputedStyle(p).color) && getComputedStyle(o, '::after').content.includes('…'); };
  const cham = document.createTreeWalker(phamVi, NodeFilter.SHOW_TEXT);
  for (let n = cham.nextNode(); n; n = cham.nextNode()) {
    const chu = n.data.replace(/\s+/g, ' ').trim(), p = n.parentElement;
    if (!chu || /^(SCRIPT|STYLE|OPTION)$/.test(p.tagName) || !hien(p)) continue;
    const kp = p.getBoundingClientRect(); if (kp.width < 3 || kp.height < 3) continue;   // chữ chỉ cho trình đọc màn hình
    rg.selectNodeContents(n);
    const doan = [...rg.getClientRects()].filter(q => q.width > 1 && q.height > 1); if (!doan.length) continue;
    const noi = `"${chu.slice(0, 40)}" ở ${moTa(p)}`;
    if (trenCung) {
      const h = trenCung.getBoundingClientRect(), cuon = trongCuon(p, trenCung);
      if (doan.some(q => q.left < h.left - 1 || q.right > h.right + 1 || (!cuon && (q.top < h.top - 1 || q.bottom > h.bottom + 1)))) { ra.ngoaiHop.push(noi); continue; }
      for (let a = p; a !== trenCung; a = a.parentElement) {   // khung có viền hai bên gần nhất: chữ phải chừa ít nhất 6px mỗi bên
        const c = getComputedStyle(a); if (parseFloat(c.borderLeftWidth) < 1 || parseFloat(c.borderRightWidth) < 1 || c.textOverflow === 'ellipsis') continue;
        const k = a.getBoundingClientRect(); if (doan.some(q => q.right > k.right - 6 || q.left < k.left + 6)) ra.sat.push(`${noi} chạm viền ${moTa(a)}`);
        break;
      }
    }
    let laTien = false;
    for (const m of n.data.matchAll(/[-−]?\d{1,3}(?:\.\d{3})+/g)) {
      laTien = true; rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length);
      const qs = [...rg.getClientRects()].filter(q => q.width > 1);
      if (new Set(qs.map(q => tron(q.top))).size > 1) { ra.tien.push(`gãy dòng: ${noi}`); continue; }
      const k = qs[0] && !daBao(p) ? lo(p, qs[0]) : 3;
      if (k > 0 && k < 3) ra.tien.push(`chỉ thấy một phần: ${noi}`);
      else if (!k && !trongCuon(p, root)) ra.tien.push(`bị che hoặc nằm ngoài màn: ${noi}`);
    }
    if (laTien || trongCuon(p, root)) continue;
    const bot = (() => { for (let a = p, i = 0; a && a !== root && i < 4; a = a.parentElement, i++) if (getComputedStyle(a).textOverflow === 'ellipsis' && a.scrollWidth > a.clientWidth) return true; return false; })();
    if (!bot && doan.some(q => lo(p, q) < 3)) ra.che.push(noi);
  }
  for (const o of phamVi.querySelectorAll('input:not([type=checkbox]):not([type=radio])')) if (hien(o) && /\d\.\d{3}/.test(o.value) && o.scrollWidth > o.clientWidth + 1) ra.tien.push(`ô nhập không thấy hết số: ${o.value.length} ký tự trong ${o.clientWidth}px`);

  // Nhãn phải nằm trên một dòng: gom theo tâm dòng, vì chữ to nhỏ cạnh nhau có đỉnh khác nhau.
  for (const s of motDong) for (const el of phamVi.querySelectorAll(s)) {
    if (!hien(el)) continue; rg.selectNodeContents(el);
    const tam = [...rg.getClientRects()].filter(q => q.width > 1 && q.height > 1).map(q => (q.top + q.bottom) / 2).sort((a, b) => a - b);
    if (tam.some((t, i) => i && t - tam[i - 1] > 9)) ra.gay.push(`"${el.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)}" ở ${moTa(el)}`);
  }
  for (const el of [phamVi, ...phamVi.querySelectorAll('*')]) if (cuonDuoc(el, 'y') && hien(el) && el.clientHeight > 20 && el.tagName !== 'TEXTAREA') ra.cuon.push({ ten: moTa(el), long: !!(el !== phamVi && trongCuon(el.parentElement, phamVi)) });

  if (trenCung) { const h = trenCung.getBoundingClientRect(); if (h.left < R.left - 1 || h.right > R.right + 1 || h.top < R.top - 1 || h.bottom > R.bottom + 1) ra.ngoaiHop.push(`cả hộp ${moTa(trenCung)} vượt ra ngoài màn`); }
  for (const [ten, s] of Object.entries(khoi)) {
    const el = root.querySelector(s); if (!el || !hien(el)) { ra.khoi[ten] = null; continue; }
    const q = el.getBoundingClientRect(), chu = new Set(), kieu = new Set(), w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n && chu.size < 400; n = w.nextNode()) { const t = n.data.replace(/\s+/g, ' ').trim(); if (!t || !hien(n.parentElement)) continue; const c = getComputedStyle(n.parentElement); chu.add(t); kieu.add(`${c.fontSize} ${c.fontWeight} ${c.color}`); }
    ra.khoi[ten] = { x: tron(q.left - R.left), y: tron(q.top - R.top), w: tron(q.width), h: tron(q.height), chu: [...chu], nut: [...new Set([...el.querySelectorAll('button,a,label')].filter(hien).map(e => e.innerText.replace(/\s+/g, ' ').trim()))], kieu: [...kieu].sort() };
  }
  if (dauCot) for (const th of root.querySelectorAll(dauCot.o)) { const q = th.getBoundingClientRect(); ra.cot[th.getAttribute(dauCot.ten)] = [tron(q.left - R.left), tron(q.width)]; }
  return ra;
}

/** Vùng bấm thật của từng nút, ô nhập (kể cả phần nới bằng ::after và nhãn bọc ngoài), dò bằng elementFromPoint từ tâm ra bốn phía. Bảng chỉ lấy ba dòng đầu. */
function vungBam({ goc, hop, dong }) {
  const root = document.querySelector(goc), hien = el => el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const phamVi = [...root.querySelectorAll(hop)].filter(hien).at(-1) || root, dau = new Set([...root.querySelectorAll(dong)].slice(0, 3)), ra = [];
  for (const el of phamVi.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, summary')) {
    if (el.disabled || !hien(el)) continue; const hang = el.closest(dong); if (hang && !dau.has(hang)) continue;
    const e = el.closest('label') || el, q = e.getBoundingClientRect(), cx = (q.left + q.right) / 2, cy = (q.top + q.bottom) / 2;
    if ((() => { for (let c = e.parentElement; c && c !== root; c = c.parentElement) if (/auto|scroll/.test(getComputedStyle(c).overflowY)) { const k = c.getBoundingClientRect(); return q.top < k.top || q.bottom > k.bottom; } return false; })()) continue;   // mới ló một phần ở mép vùng cuộn: cuộn thêm là đủ
    const cua = (x, y) => { const n = document.elementFromPoint(x, y); return !!n && (n === e || e.contains(n)); };
    if (!cua(cx, cy)) continue;
    let t = cy, b = cy, l = cx, r = cx;
    while (cy - t < 40 && cua(cx, t - 1)) t--; while (b - cy < 40 && cua(cx, b + 1)) b++; while (cx - l < 60 && cua(l - 1, cy)) l--; while (r - cx < 60 && cua(r + 1, cy)) r++;
    ra.push({ ten: (el.getAttribute('aria-label') || el.textContent || el.tagName).replace(/\s+/g, ' ').trim().replace(/\d{3,}[\d.]*/g, '#').slice(0, 30), lop: typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : '', w: Math.round(r - l + 1), h: Math.round(b - t + 1), trongBang: !!hang });
  }
  return ra;
}

/** Phần tử đang nhận tiêu điểm: thuộc khối nào, có viền nhìn thấy không, có bị khối ghim đè không. */
function tieuDiem({ goc, khoi, hop }) {
  const a = document.activeElement, root = document.querySelector(goc);
  if (!a || a === document.body || !root.contains(a)) return { noi: 'ngoài màn', ten: a ? a.tagName : '', id: '' };
  const kh = a.closest(hop) ? 'hộp' : (Object.entries(khoi).find(([, s]) => a.closest(s)) || ['khác'])[0];
  const q = a.getBoundingClientRect(), s = getComputedStyle(a), at = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
  const tr = a.closest('tr');
  return { noi: kh, ten: (a.getAttribute('aria-label') || a.textContent || a.tagName).replace(/\s+/g, ' ').trim().slice(0, 40), id: [a.tagName, a.dataset.fk || a.dataset.p || a.dataset.act || a.dataset.k || a.dataset.sel || a.dataset.how || '', tr ? tr.dataset.stt || tr.className : '', [...a.ownerDocument.querySelectorAll('*')].indexOf(a)].join('|'), vien: (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 1) || s.boxShadow !== 'none', che: !(at && (at === a || a.contains(at) || at.contains(a) || at.closest('label')?.contains(a))) };
}

/** Các phần tử nhận Tab được bên trong hộp đang mở trên cùng, theo thứ tự: chuẩn để so với đường Tab thật. */
function nhanTab({ goc, hop }) {
  const h = [...document.querySelector(goc).querySelectorAll(hop)].filter(e => e.checkVisibility({ visibilityProperty: true })).at(-1); if (!h) return [];
  const el = [...document.querySelectorAll('*')];
  return [...h.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, summary, [tabindex]')].filter(e => !e.disabled && e.tabIndex >= 0 && e.checkVisibility({ visibilityProperty: true })).map(e => ({ i: el.indexOf(e), ten: (e.getAttribute('aria-label') || e.textContent || e.dataset.p || e.tagName).replace(/\s+/g, ' ').trim().slice(0, 30) }));
}
/** Vị trí phần tử đang nhận tiêu điểm trong toàn trang, cùng cách đánh số với `nhanTab`. */
const viTri = () => [...document.querySelectorAll('*')].indexOf(document.activeElement);

/** Tỉ lệ điểm ảnh khác nhau giữa hai ảnh PNG (base64). Chạy trong một trang trống. */
async function khacAnh([a, b]) {
  const doc = async s => { const m = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()), c = new OffscreenCanvas(m.width, m.height), x = c.getContext('2d'); x.drawImage(m, 0, 0); return x.getImageData(0, 0, m.width, m.height); };
  const [p, q] = await Promise.all([doc(a), doc(b)]); if (p.width !== q.width || p.height !== q.height) return null;
  let n = 0; for (let i = 0; i < p.data.length; i += 4) if (Math.max(Math.abs(p.data[i] - q.data[i]), Math.abs(p.data[i + 1] - q.data[i + 1]), Math.abs(p.data[i + 2] - q.data[i + 2])) > 24) n++;
  return Math.round(n / (p.width * p.height) * 1000) / 10;
}

module.exports = { demDong, phanGhim, doMan, vungBam, tieuDiem, nhanTab, viTri, khacAnh };
