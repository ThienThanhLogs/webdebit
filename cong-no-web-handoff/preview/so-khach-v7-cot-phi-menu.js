/* Sổ khách V7 bản live — chữ và thứ tự của menu cột phụ phí (so-khach-v7-cot-phi-ui.js dùng). Hàm thuần: nhận số đã tính,
 * trả HTML đã thoát; không đọc ctx hay DOM.
 * Cột chung (COT-PHU-PHI-02): "Cột X · áp dụng cho mọi sổ" — dời, ẩn ở mọi sổ. Cột riêng của sổ (COT-PHU-PHI-03, sau bộ chung):
 * "Cột X · chỉ sổ này" — dời trong các cột riêng, Dùng cho mọi sổ, Bỏ khỏi sổ này. "+ Cột phí" thêm cột cho sổ đang mở. */
globalThis.SoKhachV7ColMenu = (() => {
  'use strict';
  // Dời một cột qua cột đang hiện kế bên trong cùng nhóm (tháng khóa ẩn cột trống: dời qua cột trống không thấy gì đổi).
  // list: cả nhóm theo thứ tự; shown: phần đang hiện của nhóm. null ở hai đầu.
  function moved(list, shown, id, step) {
    const at = shown.indexOf(id), near = shown[at + step];
    if (at < 0 || near === undefined) return null;
    const next = list.filter(other => other !== id);
    next.splice(next.indexOf(near) + (step > 0 ? 1 : 0), 0, id);
    return next;
  }
  const item = (escape, act, label, { disabled = false, note = '', typeId = '' } = {}) =>
    `<button type="button" role="menuitem" class="fee-col-item" data-act="${act}"${typeId === '' ? '' : ` data-fee-type="${typeId}"`}`
    + `${disabled ? ' disabled' : ''}><span>${label}</span>${note ? `<small>${escape(note)}</small>` : ''}</button>`;
  const footer = admin => `<p class="fee-col-pop-foot">${admin
    ? '<a href="/loai-phu-phi.html">Loại mới, đổi tên, chi hộ: Quản trị › Loại phụ phí</a>'
    : 'Loại mới, đổi tên, chi hộ: nhờ quản lý sửa ở Quản trị › Loại phụ phí.'}</p>`;
  const sumNote = (sum, money) => sum === undefined ? 'Tháng này cột trống' : `Tháng này ${money(sum)} → cột Khác`;

  // Menu một cột. book: cột riêng của sổ; at/count: chỗ của cột trong nhóm đang hiện; sum: tiền loại đó tháng đang xem.
  // ocean: cột Cước tàu (COT-CUOC-TAU-01) chỉ làm cột riêng của một sổ, luôn đứng ngay sau Đơn giá: không có mục dời hay Dùng cho mọi sổ.
  function column({ escape, money, name, book, at, count, sum, admin, ocean = false }) {
    const label = escape(name);
    return `<p class="fee-col-pop-head">Cột <b>${label}</b> · ${book ? 'chỉ sổ này' : 'áp dụng cho mọi sổ'}</p>`
      + (ocean ? '' : item(escape, 'left', '← Dời sang trái', { disabled: at <= 0 })
        + item(escape, 'right', 'Dời sang phải →', { disabled: at < 0 || at >= count - 1 })
        + '<div class="fee-col-pop-sep" role="separator"></div>')
      + (book
        ? (ocean ? '' : item(escape, 'share', 'Dùng cho mọi sổ', { note: 'Thêm vào bộ cột chung, hiện ở mọi sổ' }))
          + item(escape, 'drop', `Bỏ cột ${label} khỏi sổ này`, { note: sumNote(sum, money) })
        : item(escape, 'hide', `Ẩn cột ${label} ở mọi sổ`, { note: sumNote(sum, money) }))
      + footer(admin);
  }
  // Menu "+ Cột phí": loại đang dùng chưa có cột ở sổ này, loại có tiền trong tháng đang xem đứng đầu (nhiều tiền trước).
  function add({ escape, money, types, admin }) {
    const list = [...types].sort((a, b) => (a.sum === undefined) - (b.sum === undefined)
      || (a.sum !== undefined && b.sum !== a.sum ? (b.sum > a.sum ? 1 : -1) : 0) || a.name.localeCompare(b.name, 'vi'));
    const items = list.map(type => item(escape, 'add', escape(type.name),
      { typeId: type.id, note: type.sum !== undefined ? `trong Khác: ${money(type.sum)}`
        : type.ocean ? 'khách tự trả hãng tàu, trừ khỏi tiền; kèm cột Nội địa, DV hải quan' : 'tháng này chưa có' })).join('');
    return '<p class="fee-col-pop-head">Thêm cột cho sổ này<small>Muốn có ở mọi sổ: thêm rồi bấm tên cột › Dùng cho mọi sổ.</small></p>'
      + (items ? `<div class="fee-col-grid">${items}</div>` : '<p class="fee-col-pop-empty">Mọi loại đang dùng đã có cột.</p>') + footer(admin);
  }
  return { moved, column, add };
})();
if (typeof module !== 'undefined') module.exports = globalThis.SoKhachV7ColMenu;
