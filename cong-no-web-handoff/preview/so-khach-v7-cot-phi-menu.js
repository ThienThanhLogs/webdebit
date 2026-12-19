/* Sổ khách V7 bản live — nội dung menu cột phụ phí và hộp hỏi trước khi đổi (so-khach-v7-cot-phi-ui.js dùng; MENU-COT-01). Hàm thuần:
 * nhận số đã tính, trả dữ liệu cho CongNoMenu và CongNoModal; không đọc ctx hay DOM.
 * Nhóm theo phạm vi ảnh hưởng: cột chung (COT-PHU-PHI-02) thì dời, ẩn ở mọi sổ; cột riêng (COT-PHU-PHI-03) thì dời, bỏ chỉ ở sổ này,
 * rồi Dùng cho mọi sổ; nhóm cuối là lối sang trang danh mục, chỉ quản lý có. Mục không mang tên cột: nút tiêu đề ngay cạnh đã nói,
 * và mục không thể ghi tên cột khác. Mục có `ask` (tên kết thúc bằng "…") mở hộp hỏi; hậu quả về tiền chỉ nằm ở hộp đó. */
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
  const manage = admin => admin ? [{ items: [{ label: 'Quản lý loại phụ phí', icon: 'settings', act: 'manage', href: '/loai-phu-phi.html' }] }] : [];

  // Menu một cột. book: cột riêng của sổ; at/count: chỗ của cột trong nhóm đang hiện.
  // ocean: cột Cước tàu (COT-CUOC-TAU-01) chỉ làm cột riêng của một sổ, luôn đứng ngay sau Đơn giá: không có mục dời hay Dùng cho mọi sổ.
  function column({ book, at, count, admin, ocean = false }) {
    const move = ocean ? [] : [{ label: 'Dời sang trái', icon: 'left', act: 'left', disabled: at <= 0 },
      { label: 'Dời sang phải', icon: 'right', act: 'right', disabled: at < 0 || at >= count - 1 }];
    return [...(book
      ? [{ label: 'Chỉ sổ này', items: [...move, { label: 'Bỏ cột…', icon: 'remove', act: 'drop', ask: true }] },
        { items: ocean ? [] : [{ label: 'Dùng cho mọi sổ', icon: 'share', act: 'share' }] }]
      : [{ label: 'Áp dụng cho mọi sổ', items: [...move, { label: 'Ẩn cột…', icon: 'hide', act: 'hide', ask: true }] }]), ...manage(admin)];
  }
  // Menu "Thêm cột phí": loại đang dùng chưa có cột ở sổ này. Loại có tiền trong tháng đang xem đứng đầu (nhiều tiền trước), số ở mép phải.
  function add({ money, types, admin }) {
    const list = [...types].sort((a, b) => (a.sum === undefined) - (b.sum === undefined)
      || (a.sum !== undefined && b.sum !== a.sum ? (b.sum > a.sum ? 1 : -1) : 0) || a.name.localeCompare(b.name, 'vi'));
    return [{ label: list.length ? 'Thêm cột cho sổ này' : 'Mọi loại phí đang dùng đã có cột',
      aside: list.some(type => type.sum !== undefined) ? 'Ở cột Khác' : '',
      items: list.map(type => ({ label: type.ocean ? `${type.name}…` : type.name, icon: 'plus', act: 'add', typeId: type.id, ask: type.ocean === true,
        amount: type.sum === undefined ? '' : money(type.sum) })) }, ...manage(admin)];
  }
  // Hộp hỏi: các cặp [nhãn, hậu quả, đậm]; chỉ dòng đụng tiền mới đậm. month: "12/2026" đang xem; sum: tiền loại đó của sổ trong tháng ấy.
  function ask({ act, name, month, sum, money }) {
    if (act === 'add') return { title: `Thêm cột ${name} cho sổ này?`, button: 'Thêm cột',
      rows: [['Dùng khi', 'Khách tự trả hãng tàu'], ['Số gõ vào', 'Trừ khỏi Thành tiền', true], ['Thêm kèm', 'DV hải quan, Nội địa']] };
    const here = [`Sổ này, tháng ${month}`, sum === undefined ? 'Cột trống' : `${money(sum)} → cột Khác`, true], total = ['Tổng tiền, số nợ', 'Không đổi'];
    return act === 'hide'
      ? { title: `Ẩn cột ${name} ở mọi sổ?`, button: 'Ẩn ở mọi sổ', rows: [here, ['Sổ khác', 'Cũng gộp vào cột Khác'], total] }
      : { title: `Bỏ cột ${name} khỏi sổ này?`, button: 'Bỏ khỏi sổ này', rows: [here, total] };
  }
  return { moved, column, add, ask };
})();
if (typeof module !== 'undefined') module.exports = globalThis.SoKhachV7ColMenu;
