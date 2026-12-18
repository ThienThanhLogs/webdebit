'use strict';
// Hàm đo của bộ quét bố cục (scripts/quet-bo-cuc.js). `doTrang` chạy TRONG trang (page.evaluate), nên phải tự đủ:
// không dùng biến ngoài hàm. Trả { rong, trang, muc: [{loai, el, px, ghiChu}] }.
//
// Năm loại lỗi (đều là lỗi người kiểm thử gặp trên web thật 18/12/2026):
//   trang-cuon-ngang  scrollWidth của trang lớn hơn bề rộng cửa sổ.
//   khoi-bi-cat       khối (bảng, nút, chữ không xuống dòng...) rộng hơn khung chứa ẩn phần tràn (overflow hidden/clip),
//                     nên phần thò ra bị cắt mất. Chữ có text-overflow: ellipsis là cắt có chủ đích, không tính.
//   cuon-long         hai thanh cuộn ngang lồng nhau: trang cuộn ngang mà một khung bên trong cũng cuộn ngang
//                     (hoặc một khung cuộn nằm trong khung cuộn khác).
//   ngoai-khung       nút, link, ô nhập, tiêu đề cột nằm ngoài khung nhìn hoặc ngoài khung chứa theo chiều ngang mà không
//                     nằm trong một khung cuộn ngang. Khung cuộn ngang (overflow-x auto/scroll) là chủ đích.
//   dai-bi-cat        dải tab hay dải viên lọc (một hàng từ ba nút trở lên, hoặc role=tablist) có mục không tới được.
//                     Dải nằm trong khung cuộn mà thanh cuộn bị ẩn (scrollbar-width: none) cũng tính: người dùng chuột không có
//                     cách cuộn và không có dấu hiệu còn mục phía sau.
// Thêm một loại ngoài năm loại trên, vì người kiểm thử gặp ở Việc cần làm (bảng 860px trong vùng 325px):
//   bang-cuon-hep     bảng nằm trong khung cuộn ngang mà khung chỉ cho thấy dưới hai phần ba bề rộng bảng (nhiều cột khuất)
//                     và cột tên không ghim bên trái (position: sticky, left khác auto). Cột tên là cột đầu, hoặc cột hai khi cột đầu chỉ là
//                     số thứ tự (Sổ khách ghim Số container, STT trôi đi). Bảng ghim cột tên là mẫu đã chốt.
// Dung sai 2px cho khung cắt và khung nhìn; trang cuộn ngang thì đo đúng từng px (scrollWidth > innerWidth).
function doTrang() {
  const TOL = 2;
  const W = window.innerWidth;
  const doc = document.documentElement;
  const cache = new Map();
  const style = el => cache.get(el) || (cache.set(el, getComputedStyle(el)), cache.get(el));
  const SKIP = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'HEAD', 'TITLE', 'NOSCRIPT', 'TEMPLATE', 'OPTION', 'OPTGROUP', 'BR', 'WBR', 'SOURCE', 'COL', 'COLGROUP', 'DATALIST']);
  const INTERACTIVE = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [tabindex]:not([tabindex="-1"]), th';
  const CLICKABLE = 'button, a[href], [role=tab], [role=button], label, summary';
  const px = v => Math.round(v * 10) / 10;

  const desc = el => {
    let d = el.tagName.toLowerCase();
    if (el.id) d += '#' + el.id;
    else if (el.classList.length) d += '.' + [...el.classList].slice(0, 2).join('.');
    const text = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    return text ? `${d} "${text}"` : d;
  };
  const isVisible = el => {
    if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width >= 4 && r.height >= 4;
  };
  const scrolls = s => s.overflowX === 'auto' || s.overflowX === 'scroll';
  const clips = s => s.overflowX === 'hidden' || s.overflowX === 'clip';

  const hiddenBar = s => s.scrollbarWidth === 'none';
  // Khối (l, r theo chiều ngang) đi lên qua các khung chứa tới khung nhìn. Trả null nếu tới được, còn không trả
  // { px, frame } với frame là khung ẩn phần tràn đã cắt nó (null là cửa sổ). Khung cuộn ngang là đường tới được:
  // sau nó chỉ còn phần nhìn thấy của khung cuộn tính tiếp. `from` là phần tử đầu tiên xét làm khung. `strict`: khung cuộn
  // mà ẩn thanh cuộn cũng tính là khung cắt (dùng cho dải tab).
  const reach = (box, from, owner, strict = false) => {
    let l = box.left, r = box.right;
    if (style(owner).position !== 'fixed') {
      for (let a = from; a && a !== document.body && a !== doc; a = a.parentElement) {
        const s = style(a);
        if (s.overflowX === 'visible') continue;
        const ar = a.getBoundingClientRect();
        const cl = ar.left + a.clientLeft, cr = cl + a.clientWidth;
        if (r > cr + TOL || l < cl - TOL) {
          if (!scrolls(s) || (strict && hiddenBar(s))) return { px: Math.max(r - cr, cl - l), frame: a, bar: scrolls(s) };
          l = Math.max(l, cl); r = Math.min(r, cr);
          if (r < l) { l = cl; r = cr; }
        }
      }
    }
    return r > W + TOL || l < -TOL ? { px: Math.max(r - W, -l), frame: null } : null;
  };
  const reachEl = (el, strict = false) => reach(el.getBoundingClientRect(), el.parentElement, el, strict);
  // Khung có text-overflow: ellipsis cắt chữ và liên kết bên trong bằng dấu "…": cắt có chủ đích. Nút và ô nhập thì không
  // có dấu "…", nên vẫn tính.
  const ellipsisCut = (out, el) => out && out.frame && style(out.frame).textOverflow === 'ellipsis' && !el.matches('button, input, select, textarea');

  const all = [...document.body.querySelectorAll('*')].filter(e => !SKIP.has(e.tagName) && e.closest('svg') === (e.tagName === 'svg' ? e : null));
  const vis = new Set(all.filter(isVisible));
  const muc = [];
  const add = (loai, el, pxOver, ghiChu = '') => muc.push({ loai, el, px: px(pxOver), ghiChu });

  // 1. Trang cuộn ngang.
  const pageW = Math.max(doc.scrollWidth, document.body.scrollWidth);
  const widest = [...vis].map(e => ({ e, r: e.getBoundingClientRect().right })).filter(x => x.r > W + TOL).sort((a, b) => b.r - a.r).slice(0, 2);
  if (pageW > W) add('trang-cuon-ngang', 'trang', pageW - W, widest.length ? `rộng nhất: ${widest.map(x => `${desc(x.e)} tới ${px(x.r)}px`).join('; ')}` : '');

  // 5. Dải tab / dải viên lọc. Mục của dải chỉ tính vào loại này, không tính lại ở loại 2 và 4.
  const stripKids = new Set();
  for (const e of vis) {
    const tablist = e.getAttribute('role') === 'tablist';
    const kids = tablist ? [...e.querySelectorAll(CLICKABLE)].filter(k => vis.has(k)) : [...e.children].filter(k => vis.has(k));
    if (!kids.length) continue;
    if (!tablist) {
      if (kids.length < 3 || !kids.every(k => k.matches(CLICKABLE))) continue;
      const tops = kids.map(k => k.getBoundingClientRect().top);
      if (Math.max(...tops) - Math.min(...tops) > 6) continue;
    }
    kids.forEach(k => stripKids.add(k));
    const bad = kids.map(k => reachEl(k, true)).filter(Boolean);
    if (bad.length) add('dai-bi-cat', desc(e), Math.max(...bad.map(b => b.px)), `${bad.length}/${kids.length} mục không tới được${bad.some(b => b.bar) ? ' (khung cuộn ẩn thanh cuộn)' : ''}`);
  }
  const inStrip = el => { for (let a = el; a; a = a.parentElement) if (stripKids.has(a)) return true; return false; };

  // 4. Nút, link, ô nhập, tiêu đề cột không tới được theo chiều ngang.
  for (const e of vis) {
    if (!e.matches(INTERACTIVE) || inStrip(e)) continue;
    const out = reachEl(e);
    if (out && !ellipsisCut(out, e)) add('ngoai-khung', desc(e), out.px, out.frame ? `bị khung ${desc(out.frame)} cắt` : 'ngoài khung nhìn');
  }

  // 2. Khối và chữ bị khung ẩn phần tràn cắt. Chỉ báo khối ngoài cùng của mỗi khung (con của nó thò ra là hệ quả).
  const cut = new Map();
  const consider = (key, out, ownerEl) => {
    if (!out || !out.frame || inStrip(ownerEl) || ellipsisCut(out, key.nodeType === Node.TEXT_NODE ? document.body : key)) return;
    cut.set(key, { out, ownerEl });
  };
  for (const e of vis) consider(e, reachEl(e), e);
  const range = document.createRange();
  for (const e of vis) {
    if (style(e).display === 'none') continue;
    for (const n of e.childNodes) {
      if (n.nodeType !== Node.TEXT_NODE || !n.textContent.trim()) continue;
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width < 4) continue;
      consider(n, reach(r, e, e), e);
    }
  }
  for (const [key, { out, ownerEl }] of cut) {
    const parent = key.nodeType === Node.TEXT_NODE ? ownerEl : key.parentElement;
    const up = cut.get(parent);
    if (up && up.out.frame === out.frame) continue;
    add('khoi-bi-cat', desc(ownerEl), out.px, `khung ${desc(out.frame)}`);
  }

  // 3. Hai thanh cuộn ngang lồng nhau. Khung chỉ tính là cuộn khi thật sự có phần nhìn thấy nằm ngoài nó.
  const scrollers = [...vis].filter(e => {
    const s = style(e);
    if (!scrolls(s) || e.scrollWidth <= e.clientWidth + TOL) return false;
    const er = e.getBoundingClientRect(), cl = er.left + e.clientLeft, cr = cl + e.clientWidth;
    return [...e.querySelectorAll('*')].some(c => vis.has(c) && (c.getBoundingClientRect().right > cr + TOL || c.getBoundingClientRect().left < cl - TOL));
  });
  const pageScrolls = pageW > W && ![doc, document.body].some(e => clips(style(e)));
  const scrollerSet = new Set(scrollers);
  for (const s of scrollers) {
    let outer = null;
    for (let a = s.parentElement; a && !outer; a = a.parentElement) if (scrollerSet.has(a)) outer = a;
    if (pageScrolls) add('cuon-long', desc(s), s.scrollWidth - s.clientWidth, `trang cũng cuộn ngang (tràn ${pageW - W}px)`);
    else if (outer) add('cuon-long', desc(s), s.scrollWidth - s.clientWidth, `nằm trong khung cuộn ${desc(outer)}`);
  }
  // Bảng trong khung cuộn ngang chỉ cho thấy dưới hai phần ba bề rộng bảng. Miễn khi cột đầu ghim bên trái (ô đầu dòng
  // `position: sticky` với `left` khác auto, ở dòng đầu và dòng cuối): cuộn mà vẫn thấy tên dòng là mẫu bảng đã chốt (CHUAN-GIAO-DIEN-01).
  const pinned = table => {
    const stuck = cell => style(cell).position === 'sticky' && style(cell).left !== 'auto';
    const rows = [...table.querySelectorAll('tr')].map(row => [...row.children].slice(0, 2)).filter(cells => cells.length);
    if (!rows.length) return false;
    if ([rows[0], rows[rows.length - 1]].every(cells => stuck(cells[0]))) return true;
    // Cột hai ghim: bỏ dòng có ô gộp cột ở đầu (dòng cộng, dòng hỏi), dòng đó không có ô tên riêng.
    const named = rows.filter(cells => cells.length === 2 && cells.every(cell => cell.colSpan === 1));
    return named.length > 0 && named.every(cells => stuck(cells[1]));
  };
  for (const s of scrollers) {
    const table = s.querySelector('table');
    if (table && s.clientWidth * 1.5 <= s.scrollWidth && !pinned(table)) add('bang-cuon-hep', desc(s), s.scrollWidth - s.clientWidth, `thấy ${s.clientWidth} trong ${s.scrollWidth}px, cột đầu không ghim`);
  }
  return { rong: W, trang: pageW, muc };
}

module.exports = { doTrang };
