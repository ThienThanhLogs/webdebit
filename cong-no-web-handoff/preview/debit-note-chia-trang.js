/* Chia trang A4 ngang theo chiều cao đo thật (docs/debit-note-v4/SPEC.md mục 6), chung cho tờ in một tháng (debit-note-v4.js) và nhiều
 * tháng (debit-note-nhieu-thang-in.js). Mỗi bên tự vẽ trang bằng `render(doc, kind, rows, page, pages, { measure })`. */
const DebitNoteChiaTrang = (() => {
  'use strict';
  // fits(kind, rows) → true khi trang loại kind với các dòng đó vừa một trang. Dòng Total luôn đi cùng ít nhất 3 dòng.
  // cut(rest, low): số dòng cuối cùng được giữ ở trang, để chứng từ nhiều tháng không ngắt ngay sau dòng tên tháng.
  function paginate(rows, fits, cut = (rest, low) => low) {
    if (fits('single', rows)) return [{ kind: 'single', rows }];
    const pages = [];
    let at = 0, kind = 'first';
    for (;;) {
      const rest = rows.slice(at);
      if (kind !== 'first' && (rest.length <= 1 || fits('last', rest))) { pages.push({ kind: 'last', rows: rest }); break; }
      const cand = rest.slice(0, Math.max(rest.length - 3, 1));
      let low = 1, high = cand.length;   // số dòng lớn nhất vừa trang, tìm nhị phân; một dòng không vừa vẫn xếp một dòng
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (fits(kind, cand.slice(0, mid))) low = mid; else high = mid - 1;
      }
      low = cut(rest, low);
      pages.push({ kind, rows: rest.slice(0, low) });
      at += low; kind = 'middle';
    }
    return pages;
  }

  // Đo trong một document thật (khung in hoặc trang Playwright): dựng trang ở chiều cao tự nhiên rồi so với 210mm.
  function measurer(target, render) {
    const box = target.createElement('div');
    box.style.cssText = 'position:absolute;left:-10000px;top:0;visibility:hidden';
    target.body.append(box);
    box.innerHTML = '<div style="height: 210mm"></div>';
    const limit = box.firstChild.getBoundingClientRect().height;
    return {
      fits(doc, kind, rows) {
        box.innerHTML = render(doc, kind, rows, 99, 99, { measure: true });
        return box.firstChild.getBoundingClientRect().height <= limit + 0.5;
      },
      done() { box.remove(); },
    };
  }
  function split(doc, target, rows, render, cut) {
    const measure = measurer(target, render);
    try { return paginate(rows, (kind, part) => measure.fits(doc, kind, part), cut); } finally { measure.done(); }
  }
  return { paginate, split };
})();
if (typeof module !== 'undefined') module.exports = DebitNoteChiaTrang;
