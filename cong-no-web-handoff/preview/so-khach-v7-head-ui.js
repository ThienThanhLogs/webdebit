/* Sổ khách V7 bản live — phần trái đầu trang: tên khách ▾ và mặt hàng của sổ, cùng cách đóng menu ⋯. Trang khách chỉ còn Sổ: ba thẻ Tình hình, Trao đổi,
 * Hồ sơ và thanh thẻ đã bỏ (BO-THE-KHACH-01); link cũ còn the= thì vẫn mở Sổ vì không phần nào đọc tham số đó.
 * Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).head = ctx => {
  'use strict';
  const { root, live, customerId, escape } = ctx;
  const { fold, commodityText, transportText } = CongNoFormat;
  // Ô tìm khách lên thanh trên như các trang khác (audit UX 4.1) để đầu trang đủ chỗ; dời ngay lúc cài (sổ đọc lỗi vẫn tìm được
  // khách khác), giữ trình nghe của so-khach-v7-api.js.
  const picker = document.querySelector('#customer-picker'), topbar = document.querySelector('.topbar');
  if (picker?.id === 'customer-picker' && topbar) {
    topbar.append(picker);
    picker.classList.add('in-bar');
    picker.setAttribute('popover', 'auto');
    const search = picker.querySelector('#customer-search');
    search.setAttribute('autofocus', '');
    search.placeholder = 'Gõ tên khách, mặt hàng hoặc số cont';
    search.addEventListener('focus', () => search.select());
  }

  // "Tên ▾" (SO-GON-08 mục 10 bỏ chữ "Sổ khách /": menu trái đã cho biết đang ở Sổ khách), bấm mở hộp đổi khách. Tên viết đủ, không
  // cắt (audit P1-1): tên dài thì xuống dòng. SO-GON-08 mục 23: dòng nhỏ dưới tên là mặt hàng · cảng/bộ của sổ (một sổ một mặt hàng,
  // V7-MH), cùng chữ với khung Ghi phiếu thu. Chưa tải được danh sách khách thì không ghi gì, không đoán là chưa phân loại.
  function goods(row) {
    if (!row) return '';
    const noMode = fold(row.commodity) === 'sau rieng' && !transportText(row.transport_mode);   // chỉ sầu riêng phải tách cảng/bộ
    const text = noMode ? `${row.commodity} · chưa ghi cảng/bộ` : commodityText(row.commodity, row.transport_mode);
    return `<span class="page-goods${noMode || !row.commodity ? ' missing' : ''}">${escape(text)}</span>`;
  }
  function pageHead() {
    const label = live.customerName(customerId) ?? `#${customerId}`;
    const row = live.customerRow?.(customerId);
    const name = String(row?.display_name ?? row?.name ?? '');
    // Hai sổ trùng nhãn thì nhãn có thêm " · sổ <id>" (customerLabels): giữ phần đó để phân biệt.
    const shown = name && label.startsWith(`${name} · `) ? `${name}${/ · sổ \d+$/.exec(label)?.[0] ?? ''}` : label;
    return '<div class="page-who"><button type="button" class="customer-switch" popovertarget="customer-picker" title="Đổi sang khách khác">'
      // data-hoi-dap-khach: ô chat Hỏi đáp đọc tên này để gợi ý câu hỏi về đúng khách đang mở (HOI-WEB-01 mục 8).
      + `<span><span class="page-name" role="heading" aria-level="1" data-hoi-dap-khach>${escape(shown)}</span>${goods(row)}</span>`
      + '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></div>';
  }

  // Menu ⋯ đóng khi bấm ra ngoài (gồm cả bấm chip tháng) hoặc bấm Esc; Esc trả tiêu điểm về nút ⋯. Sổ tự vẽ lại thì menu vẫn mở.
  const closeMore = () => {
    const more = root.querySelector('.page-more[open]');
    if (more) more.open = false;
    return more;
  };
  document.addEventListener('click', event => { if (!event.target.closest?.('.page-more')) closeMore(); }, true);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const more = closeMore();
    if (!more) return;
    event.preventDefault();
    event.stopPropagation();
    more.querySelector('summary').focus();
  }, true);

  Object.assign(ctx, { pageHead });
};
