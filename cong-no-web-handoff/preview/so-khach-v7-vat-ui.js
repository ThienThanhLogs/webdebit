/* Sổ khách V7 bản live — VAT 8% của sổ (VAT-SO-01, specs/v7-so-vat.md): nút ở menu Cài đặt và khung đặt mốc VAT.
 * Khung cho chọn Không / Trên đơn giá / Trên cả chuyến (trừ Bảo hiểm) và tháng áp (chỉ tháng đang mở), hiện trước → sau VAT của
 * từng tháng bị đổi rồi mới ghi. Số trước lấy nguyên vat_vnd của GET; số sau model tính như máy chủ chỉ để xem, máy chủ tính lại khi
 * ghi. Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).vat = ctx => {
  'use strict';
  const { root, model, api, escape, monthLabel, submit } = ctx;
  const CHOICES = [['none', 'Không VAT'], ['price', 'Trên đơn giá'], ['row', 'Trên cả chuyến (đơn giá + phụ phí, trừ Bảo hiểm)']];
  const NAMES = { none: 'Không', price: 'Trên đơn giá', row: 'Trên cả chuyến' };
  let form = null;   // { month, base, error, saving }
  const dialog = typeof document.createElement === 'function' ? Object.assign(document.createElement('div'), {
    className: 'vat-settings', hidden: true }) : null;
  if (dialog) {
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', 'VAT 8% của sổ');
    document.body.append(dialog);
  }
  const data = () => ctx.snapshot ?? {};
  const today = () => String(data().today_month ?? '').slice(0, 7);
  // Tháng đặt được: tháng hiện tại và các tháng sổ có dòng mà cờ khóa ghi là mở (như máy chủ, thiếu cờ thì chỉ tháng hiện tại mở).
  function openMonths() {
    const flags = new Map((data().month_locks ?? []).map(row => [String(row.month).slice(0, 7), row.locked]));
    const keys = new Set([today(), ...(data().months ?? []).map(row => String(row.month).slice(0, 7)), ...flags.keys()]);
    return [...keys].filter(key => key && (flags.has(key) ? flags.get(key) === false : key === today())).sort();
  }
  const current = month => model.vatAt(data().vat, month) ?? 'none';
  // Nút trong menu Cài đặt ghi luôn trạng thái của tháng hiện tại, để biết sổ đang có VAT hay không mà không phải mở khung.
  ctx.vatSetting = () => `<button class="vat-settings-open" aria-haspopup="dialog">VAT 8%: ${escape(NAMES[current(today())])}</button>`;

  function render() {
    const months = openMonths();
    const before = current(form.month);
    const preview = form.base === before ? null : model.vatPreview(data(), form.month, form.base, ctx.feeTypes ?? []);
    const lines = preview?.rows.map(row => `<li>Tháng ${escape(monthLabel(row.monthKey))}: ${row.trips} chuyến, VAT `
      + `${escape(model.formatVnd(row.beforeVnd))} → <b>${escape(model.formatVnd(row.afterVnd))}</b></li>`).join('') ?? '';
    const total = data().total_outstanding_vnd;
    const change = preview === null ? '<p class="fee-muted">Đang là lựa chọn này: không có gì để lưu.</p>'
      : `<ul class="vat-preview">${lines || '<li>Chưa có chuyến tính tiền từ tháng này: số nợ chưa đổi.</li>'}</ul>`
        + (total == null || !preview.rows.length ? '' : `<p>Tổng còn nợ: ${escape(model.formatVnd(BigInt(total)))} → `
          + `<b>${escape(model.formatVnd(BigInt(total) + preview.deltaVnd))}</b></p>`);
    dialog.innerHTML = `<div class="fee-panel vat-panel"><header><h2>VAT 8% của sổ</h2><button type="button" class="vat-close">Đóng</button></header>
      <form class="fee-panel-body vat-form">
      <p class="fee-muted">Cộng VAT vào nợ từng chuyến web từ tháng chọn trở đi, tròn từng chuyến. Không áp cho số dư đầu, dòng sổ gốc,
      điều chỉnh và phiếu thu. Chỉ chọn được tháng đang mở; tháng sau có chuyến cũng phải đang mở.</p>
      ${months.length ? `<label class="vat-month">Áp từ tháng <select name="month">${months.map(key =>
        `<option value="${escape(key)}"${key === form.month ? ' selected' : ''}>${escape(monthLabel(key))}</option>`).join('')}</select></label>`
        : '<p role="alert">Không có tháng nào đang mở. Mở khóa tháng cần áp VAT trước.</p>'}
      <fieldset class="vat-base"><legend>Tính VAT</legend>${CHOICES.map(([value, text]) => `<label><input type="radio" name="base" value="${value}"`
        + `${value === form.base ? ' checked' : ''}> ${escape(text)}${value === before ? ' <span class="fee-muted">(đang dùng)</span>' : ''}</label>`).join('')}</fieldset>
      ${months.length ? change : ''}
      <p class="fee-error" role="alert">${escape(form.error)}</p>
      <div class="vat-actions"><button type="submit" class="vat-save"${preview === null || !months.length || form.saving ? ' disabled' : ''}>`
        + `${form.saving ? 'Đang lưu…' : 'Lưu'}</button></div></form></div>`;
  }
  function open() {
    const months = openMonths();
    const month = months.includes(today()) ? today() : months.at(-1) ?? today();
    form = { month, base: current(month), error: '', saving: false };
    dialog.hidden = false;
    render();
    dialog.querySelector('input[name="base"]:checked')?.focus();
  }
  function close() {
    form = null;
    dialog.hidden = true;
    dialog.innerHTML = '';
    // Menu Cài đặt tự đóng khi bấm nút trong đó: trả tiêu điểm về chỗ còn thấy được trên đường đã mở khung.
    [...root.querySelectorAll('.vat-settings-open, .book-settings > summary, .page-more > summary')]
      .find(element => element.getClientRects().length > 0)?.focus();
  }
  async function save() {
    form.saving = true;
    form.error = '';
    render();
    const result = await submit('bookVat', { month: `${form.month}-01`, base: form.base });
    const outcome = api.lastOutcome();
    if (outcome?.status === 'saved') { close(); return; }
    form.saving = false;
    form.error = result?.message || outcome?.result?.message || 'Chưa lưu được. Thử lại.';
    render();
  }
  root.addEventListener('click', event => {
    if (event.target.closest('.vat-settings-open')) open();
  });
  dialog?.addEventListener('click', event => {
    if (event.target.closest('.vat-close') || event.target === dialog) close();
  });
  dialog?.addEventListener('change', event => {
    if (!form) return;
    if (event.target.name === 'month') { form.month = event.target.value; form.base = current(form.month); }
    if (event.target.name === 'base') form.base = event.target.value;
    form.error = '';
    render();
    dialog.querySelector(`[name="${event.target.name}"]${event.target.name === 'base' ? ':checked' : ''}`)?.focus();
  });
  dialog?.addEventListener('submit', event => {
    event.preventDefault();
    if (form && !form.saving) save();
  });
  dialog?.addEventListener('keydown', event => {
    if (event.key === 'Escape') close();
  });
};
