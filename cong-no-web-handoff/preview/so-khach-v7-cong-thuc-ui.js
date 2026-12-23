/* Sổ khách V7 bản live — công thức của ô máy tính, như Excel (CONG-THUC-O-01, specs/v7-cong-thuc-o.md). Bấm (hay đi bàn phím tới) ô
 * Thành tiền, VAT hoặc DV hải quan: giữa thanh trên bảng chuyến ghi tên và số từng khoản (THANH-CHUYEN-01), mỗi khoản một màu và ô cùng hàng mà số đó lấy từ đó viền cùng màu. Chỉ để xem: không sửa, không gửi lệnh. Số lấy từ model.cellFormula, hàm đó chỉ trả khi cộng lại đúng bằng số đang hiện. */
(window.SoKhachV7LiveParts ??= {}).formula = ctx => {
  'use strict';
  const { root, model, escape, feeTypeName } = ctx;
  // Ô máy tính của một hàng chuyến. Ô Nội địa cùng lớp price-part nhưng người gõ, nhận ra bằng data-fee-type.
  const CELLS = { customs: 'td.price-part:not([data-fee-type])', vat: 'td.vat', amount: 'td.trip-amount' };
  const SOURCES = { price: 'td.unit-price', customs: CELLS.customs, other: 'td.fee-other', vat: CELLS.vat };
  const nameOf = key => ({ ...model.PART_NAMES, price: ctx.shownCols.includes('customs') ? model.PACKAGE_PRICE : 'Đơn giá', other: 'Khác', vat: 'VAT' })[key] ?? feeTypeName(key);
  const COLORS = 6;
  const TITLES = { customs: model.PART_NAMES.customs, vat: 'VAT', amount: 'Thành tiền' };
  let bar = null, box = null, open = null;

  // Dựng lại theo mỗi lần vẽ, đứng ngay sau nhóm Cách xem của thanh bảng chuyến.
  function mountBar() {
    open = null;
    bar = box = null;
    const view = root.querySelector?.('.trip-card .trip-view');
    if (!view) return;
    bar = document.createElement('div');
    bar.className = 'calc-bar';
    bar.innerHTML = '<div class="calc-line"><div><span class="calc-fx" aria-hidden="true">ƒx</span><span class="calc-cell"></span>'
      + '<span class="calc-box" id="cong-thuc-o" hidden></span></div></div>';
    box = bar.querySelector('.calc-box');
    view.after(bar);
    root.querySelector('.ledger-head .amount-h')?.setAttribute('title', 'Bấm một ô Thành tiền để xem cách tính');
  }
  // Công thức dài quá hai dòng của thanh thì bỏ tên ô (ô đang chọn đã có viền), để không đè tiêu đề cột.
  function paintBar(title) {
    bar.classList.remove('is-tight');
    bar.classList.toggle('is-on', Boolean(title));
    bar.querySelector('.calc-cell').textContent = title;
    box.hidden = !title;
    bar.classList.toggle('is-tight', bar.querySelector('.calc-line').offsetHeight > bar.offsetHeight);
  }

  function formulaAfterRender() {
    mountBar();
    for (const row of root.querySelectorAll?.('.trip-list tr[data-row]') ?? []) {
      for (const selector of Object.values(CELLS)) {
        const td = row.querySelector(selector);
        // Ô trống, "—", "…" đang lưu hay nhãn "chờ kiểm" không phải số thì không có công thức.
        if (!td || !/\d/.test(td.textContent)) continue;
        td.classList.add('calc');
        td.tabIndex = 0;
      }
    }
  }
  const kindOf = td => Object.keys(CELLS).find(key => td.matches(CELLS[key]));
  function formulaOf(td) {
    const info = ctx.feeTarget?.(td.closest('tr[data-row]').dataset.row.replace('-', ':'));
    const name = kindOf(td);
    return info && model.cellFormula(name, info, { shownFeeIds: ctx.shownFeeIds, shownCols: ctx.shownCols, oceanId: ctx.oceanId,
      vatBase: model.vatAt(ctx.snapshot?.vat, String(info.row.month ?? '').slice(0, 7)), feeTypes: ctx.feeTypes });
  }
  function show(td) {
    hide();
    if (!bar) return;
    const row = td.closest('tr[data-row]');
    const found = formulaOf(td);
    const keys = found ? [...new Set(found.terms.map(term => term.key))] : [];
    const color = key => `calc-${keys.indexOf(key) % COLORS + 1}`;
    for (const key of keys) row.querySelector(SOURCES[key] ?? `td[data-fee-type="${key}"]`)?.classList.add('calc-src', color(key));
    const sum = (found?.terms ?? []).map((term, index) => {
      const minus = term.vnd < 0n;
      return `${index ? (minus ? ' − ' : ' + ') : minus ? '−' : ''}<b class="${color(term.key)}"><span class="calc-name">${escape(nameOf(term.key))} </span>${model.formatVnd(minus ? -term.vnd : term.vnd)}</b>`;
    }).join('');
    box.innerHTML = !found ? 'Số ghi sẵn, không cộng từ các ô'
      : `= ${found.rate && found.terms.length > 1 ? `(${sum})` : sum}${found.rate ? ` × ${found.rate}%` : ''}`;
    td.classList.add('calc-on');
    td.setAttribute('aria-describedby', box.id);
    open = td;
    paintBar(`${TITLES[kindOf(td)]} ${row.cells[1].firstChild?.textContent.trim() ?? ''}`.trim());
  }
  function hide() {
    if (!open) return;
    open.classList.remove('calc-on');
    open.removeAttribute('aria-describedby');
    for (const td of open.closest('tr')?.querySelectorAll('td.calc-src') ?? []) {
      td.classList.remove('calc-src', ...Array.from({ length: COLORS }, (_, index) => `calc-${index + 1}`));
    }
    open = null;
    paintBar('');
  }
  root.addEventListener('click', event => {
    const td = event.target.closest('td.calc');
    if (td && !event.target.closest('button')) show(td);
  });
  // Đi bằng bàn phím (Tab, mũi tên lên xuống) thì hiện ngay khi tới ô, như Excel. Bấm chuột chờ nhả nút, để kéo chọn vùng không vướng.
  root.addEventListener('focusin', event => {
    if (event.target.matches('td.calc:focus-visible')) show(event.target);
  });
  root.addEventListener('focusout', event => { if (event.target === open) hide(); });
  root.addEventListener('keydown', event => {
    if (!event.target.matches?.('td.calc')) return;
    if (event.key === 'Escape' && open) { event.preventDefault(); hide(); }
    else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); show(event.target); }
  });
  Object.assign(ctx, { formulaAfterRender });
};
