/* Sổ khách V7 bản live — việc làm với dòng (NUT-XOA-DONG-02, specs/v7-xoa-dong-c.md; thay thùng rác hiện khi rê chuột của
 * NUT-XOA-DONG-01). Một dòng: nút ⋯ cuối dòng, luôn hiện, mở danh sách việc của dòng đó. Nhiều dòng: ô tích ở cột STT (dòng
 * xóa được) và nhóm việc làm thay chỗ các nút trên thanh bảng chuyến. Xóa/hủy luôn qua hộp hỏi giữa màn (ctx.askRows, so-khach-v7-row-ask-ui.js).
 * Danh sách việc là menu chung (cong-no-menu.js), nằm ngoài #app; sổ vẽ lại thì rowActAfterRender tích lại các dòng còn trên màn và bỏ dòng đã mất (đổi tháng
 * đang xem, dòng đã xóa). Số tiền lấy nguyên từ GET, tổng qua model (ARCH-03). Trường ctx: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).act = ctx => {
  'use strict';
  const { root, api, model, escape, showNotice } = ctx;
  const picked = new Set();   // dòng đang tích: "trip:12", "legacy:5", "adjustment:3", theo thứ tự tích
  const DOTS = '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
  const TRASH = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
  const attr = value => (typeof CSS !== 'undefined' ? CSS.escape(value) : String(value));
  const splitKey = key => { const at = String(key).indexOf(':'); return [key.slice(0, at), key.slice(at + 1)]; };

  // Ô tích ở cột STT: chỉ dòng xóa được (phiếu thu không có: hủy phiếu cần lý do riêng từng phiếu).
  const rowPick = (kind, id, what) => `<input type="checkbox" class="row-pick" data-row-target="${kind}:${escape(id)}" `
    + `aria-label="Chọn ${escape(what)}">`;
  // Nút ⋯. flags: fee (thêm phụ phí được), attrs (thuộc tính đã thoát, ví dụ cặp cấn trừ).
  const rowMore = (kind, id, what, { fee = false, attrs = '' } = {}) => `<button type="button" class="row-more" `
    + `data-more="${kind}:${escape(id)}"${fee ? ' data-fee="1"' : ''}${attrs} aria-haspopup="menu" `
    + `aria-expanded="false" aria-label="Việc với ${escape(what)}" title="Việc với dòng này">${DOTS}</button>`;

  const moreOf = key => root.querySelector(`.row-more[data-more="${attr(key)}"]`);
  const boxOf = key => root.querySelector(`.row-pick[data-row-target="${attr(key)}"]`);
  const feeKeys = () => [...picked].filter(key => moreOf(key)?.dataset.fee === '1');
  const rowPicks = ({ fee = false } = {}) => (fee ? feeKeys() : [...picked]);
  const rowPicksClear = () => { picked.clear(); paint(); };

  // ---- Việc làm với các dòng đang tích: thay chỗ các nút của thanh bảng chuyến (CSS ẩn), nên bảng không nhảy khi tích dòng đầu ----
  function paint() {
    root.querySelectorAll('.row-pick').forEach(box => { box.checked = picked.has(box.dataset.rowTarget); });
    root.querySelector('.row-bar')?.remove();
    ctx.rowPicksChanged?.();
    if (!picked.size) return;
    const sum = model.sumVnd([...picked].map(key => ctx.rowInfo(key)?.amount ?? null));
    const fee = feeKeys().length;
    const bar = document.createElement('div');
    bar.className = 'row-bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Dòng đã chọn');
    bar.innerHTML = `<strong>Đã chọn ${picked.size} dòng</strong>${sum === null ? '' : `<span class="row-bar-sum">· cộng ${CongNoFormat.money(sum, { unit: true })}</span>`}`
      + '<span class="row-bar-gap"></span>'
      + (fee ? `<button type="button" class="fee-batch">Thêm phụ phí cho ${fee} chuyến</button>` : '')
      + `<button type="button" class="row-bar-delete">${TRASH}Xóa ${picked.size} dòng</button>`
      + '<button type="button" class="row-bar-clear">Bỏ chọn</button>';
    const toolbar = root.querySelector('.trip-toolbar');
    if (toolbar) toolbar.append(bar); else root.querySelector('.book-head')?.after(bar);
  }

  // VAT-MOT-CHUYEN-01: bỏ hay tính lại VAT của riêng một chuyến; chung cho menu ⋯ và menu chuột phải ở ô VAT. null: dòng không có gì để bỏ
  // (tháng không VAT, chuyến chờ kiểm, máy chủ chưa có phần này).
  function rowVatItem(key) {
    const [kind, id] = splitKey(key), web = kind === 'trip';
    const row = (web ? ctx.snapshot?.trips : kind === 'legacy' ? ctx.snapshot?.legacy_rows : null)?.find(item => String(item.id) === id);
    if (!row || !Object.hasOwn(row, 'vat_skip') || (web ? row.status !== 'confirmed' : row.kind !== 'trip')) return null;
    const set = model.vatAt(ctx.snapshot.vat, String(row.month ?? '').slice(0, 7));
    if (!row.vat_skip && !set.price && !set.other && !set.except.length) return null;
    const fields = { target: { [web ? 'trip_id' : 'legacy_row_id']: Number(id) }, skip: !row.vat_skip };
    const label = `${fields.skip ? 'lệnh bỏ' : 'lệnh tính lại'} VAT của ${(row.current ?? row).container || 'phí lẻ'}`;
    return { label: fields.skip ? 'Không tính VAT chuyến này' : 'Tính lại VAT chuyến này', icon: fields.skip ? 'void' : 'plus', act: 'row-vat',
      run: api.tracked(async () => {
        try { await api.quick('rowVat', fields, { patch: data => model.patchRowVat(data, fields), label }); }
        catch (error) { showNotice(error.message); }   // hàng đợi không nhận (còn lệnh chưa rõ kết quả, đang ghi giá đã dán)
      }) };
  }

  // ---- Danh sách việc của một dòng: việc thêm, sửa trước; việc làm mất dòng khỏi tổng ở nhóm cuối ----
  function menuGroups(button) {
    const items = menuItems(button);
    return [{ items: items.filter(item => !item.danger) }, { items: items.filter(item => item.danger) }];
  }
  function menuItems(button) {
    const key = button.dataset.more;
    const [kind, id] = splitKey(key);
    const row = button.closest('tr');
    const click = selector => () => row?.querySelector(selector)?.click();
    if (kind === 'receipt') {
      const items = [];
      // Tháng toàn phiếu "Thu tiền" không vẽ cột hình thức (so-khach-v7-pay-ui.js): mở cột ra rồi mới sửa được ô đó.
      if (row?.querySelector('.pay-method.receipt-edit')) items.push({ label: 'Đổi hình thức', icon: 'edit', run: () => { row.closest('.pay-block')?.classList.remove('no-method'); click('.pay-method')(); } });
      if (row?.querySelector('.receipt-ref.empty')) items.push({ label: 'Thêm ghi chú', icon: 'edit', run: click('.receipt-ref.empty') });
      if (row?.querySelector('.image-clip.none')) items.push({ label: 'Thêm ảnh chứng từ', icon: 'plus', run: click('.image-clip.none') });
      items.push(button.dataset.pair
        ? { label: 'Hủy cấn trừ…', icon: 'void', danger: true, run: () => ctx.openOffsetReceipt(button) }
        : { label: 'Hủy phiếu…', icon: 'void', danger: true, run: () => ctx.askRows({ receipt: id }, { back: key }) });
      return items;
    }
    const items = button.dataset.fee === '1' ? [{ label: 'Thêm phụ phí', icon: 'plus', run: click(`td.fee-other[data-fee-target="${attr(key)}"]`) }] : [];
    const vat = rowVatItem(key);
    if (vat) items.push(vat);
    // SUA-DC-THANG-01: điều chỉnh cả tháng sửa số/ghi chú tại dòng (so-khach-v7-edit-ui.js).
    if (kind === 'adjustment') items.push({ label: 'Sửa điều chỉnh…', icon: 'edit', run: () => ctx.editAdjustment(id) });
    const label = kind === 'trip' ? 'Xóa chuyến…' : kind === 'adjustment' ? 'Xóa điều chỉnh…'
      : ctx.rowInfo(key)?.paid ? 'Xóa khoản thu…' : 'Xóa dòng…';
    items.push({ label, icon: 'trash', danger: true, run: () => ctx.askRows({ rows: [key] }, { back: key }) });
    return items;
  }
  // Mép phải menu thẳng mép phải nút. Các việc giữ đúng hàng đang thấy, nên sổ vẽ lại mà nút cũ mất thì menu đóng.
  function openMenu(button) {
    CongNoMenu.open({ name: button.getAttribute('aria-label'), opener: () => button.isConnected ? button : null, align: 'end', groups: menuGroups(button) });
  }

  root.addEventListener('click', event => {
    const more = event.target.closest('.row-more');
    if (more) { if (CongNoMenu.isOpen(more)) CongNoMenu.close(); else openMenu(more); return; }
    if (event.target.closest('.row-bar-clear')) { rowPicksClear(); return; }
    if (event.target.closest('.row-bar-delete')) ctx.askRows({ rows: [...picked] }, { back: '.row-bar-delete' });
  });
  root.addEventListener('change', event => {
    if (!event.target.matches?.('.row-pick')) return;
    const key = event.target.dataset.rowTarget;
    if (event.target.checked) picked.add(key); else picked.delete(key);
    paint();
  });

  ctx.rowActAfterRender = () => {
    if (typeof document.createElement !== 'function') return;   // trang thử không có DOM thật
    for (const key of [...picked]) if (!boxOf(key)) picked.delete(key);
    paint();
  };
  // Còn dòng tích hoặc menu đang mở (của dòng hay của cột phí): tạm dừng tự tải lại sổ.
  ctx.busyChecks.push(() => picked.size > 0 || CongNoMenu.isOpen());
  Object.assign(ctx, { rowPick, rowMore, rowPicks, rowPicksClear, rowVatItem });
};
