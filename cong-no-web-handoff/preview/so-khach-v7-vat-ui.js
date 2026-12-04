/* Sổ khách V7 bản live — VAT 8% của sổ (VAT-SO-01/02, specs/v7-so-vat.md): nút ở menu Cài đặt và khung đặt mốc VAT.
 * Khung cho chọn Không / Trên đơn giá / Trên cả chuyến (trừ Bảo hiểm) và tháng áp (tháng đang mở). Mọi số xem trước do máy chủ
 * tính (GET /api/v7/books/vat/preview, cùng phép với lệnh ghi): từng tháng bị đổi, số chuyến web và dòng sổ gốc, VAT trước → sau,
 * tháng đang khóa, dòng đã có khoản phụ phí đúng bằng VAT (phải tích xác nhận) và tháng mà cài đặt VAT khác bắt đầu đè.
 * Trang không tự tính VAT. Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).vat = ctx => {
  'use strict';
  const { root, model, api, escape, monthLabel, submit } = ctx;
  const CHOICES = [['none', 'Không VAT'], ['price', 'Trên đơn giá'], ['row', 'Trên cả chuyến (đơn giá + phụ phí, trừ Bảo hiểm)']];
  const NAMES = { none: 'Không', price: 'Trên đơn giá', row: 'Trên cả chuyến' };
  let form = null;   // { month, base, preview, confirmTyped, error, saving }
  let asked = 0;     // lượt xem trước mới nhất: câu trả lời của lựa chọn cũ về sau thì bỏ
  const dialog = typeof document.createElement === 'function' ? Object.assign(document.createElement('div'), {
    className: 'vat-settings', hidden: true }) : null;
  if (dialog) {
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', 'VAT 8% của sổ');
    document.body.append(dialog);
  }
  const data = () => ctx.snapshot ?? {};
  const key = value => String(value ?? '').slice(0, 7);
  const today = () => key(data().today_month);
  // Tháng chọn được: tháng hiện tại và các tháng sổ có dòng mà cờ khóa ghi là mở (như máy chủ, thiếu cờ thì chỉ tháng hiện tại mở).
  function openMonths() {
    const flags = new Map((data().month_locks ?? []).map(row => [key(row.month), row.locked]));
    const keys = new Set([today(), ...(data().months ?? []).map(row => key(row.month)), ...flags.keys()]);
    return [...keys].filter(month => month && (flags.has(month) ? flags.get(month) === false : month === today())).sort();
  }
  const current = month => model.vatAt(data().vat, month) ?? 'none';
  // Nút "VAT" trên thanh chuyến (SO-GON-06 sửa đổi 4/12/2026): tên đọc và chữ rê chuột ghi trạng thái của tháng hiện tại; sổ
  // đang tính VAT thì nút xanh như ổ khóa đang mở, để biết sổ có VAT hay không mà không phải mở khung.
  ctx.vatSetting = () => {
    const base = current(today());
    const say = `VAT 8%: ${escape(NAMES[base])}`;
    return `<button class="vat-settings-open${base === 'none' ? '' : ' is-on'}" aria-haspopup="dialog" aria-label="${say}" title="${say}">VAT</button>`;
  };

  const money = value => escape(model.formatVnd(BigInt(value)));
  const label = value => escape(monthLabel(key(value)));
  const lockedMonths = preview => preview.months.filter(row => row.locked).map(row => monthLabel(key(row.month)));
  function monthLine(row) {
    const counts = [row.web_rows ? `${row.web_rows} chuyến web` : '', row.legacy_rows ? `${row.legacy_rows} dòng sổ gốc` : '']
      .filter(Boolean).join(', ') || 'chưa có chuyến tính tiền';
    const typed = row.typed_rows ? `<small class="vat-warn">${row.typed_rows} dòng đã có khoản phụ phí đúng bằng VAT 8%</small>` : '';
    return `<li>Tháng ${label(row.month)}: ${counts} · VAT ${money(row.vat_before_vnd)} → <b>${money(row.vat_after_vnd)}</b>`
      + `${row.locked ? '<small class="vat-warn">Đang khóa</small>' : ''}${typed}</li>`;
  }
  function previewHtml() {
    const preview = form.preview;
    if (!preview) return '<p class="fee-muted" aria-live="polite">Đang tính số trước → sau…</p>';
    const range = preview.until_month
      ? `Chỉ đổi tới trước tháng ${label(preview.until_month)}: từ tháng đó sổ có cài đặt VAT riêng.`
      : 'Áp cho tháng này và mọi tháng sau, kể cả chuyến nhập thêm.';
    // Tháng không đổi đồng nào và không vướng gì thì không cần một dòng riêng.
    const rows = preview.months.filter(row => row.locked || row.typed_rows || row.vat_before_vnd !== row.vat_after_vnd);
    const locked = lockedMonths(preview);
    return `<p class="vat-range">${range}</p><ul class="vat-preview">${rows.map(monthLine).join('')
      || '<li>Chưa có chuyến tính tiền nào đổi VAT: số nợ chưa đổi.</li>'}</ul>`
      + `<p>Tổng còn nợ: ${money(preview.total_before_vnd)} → <b>${money(preview.total_after_vnd)}</b></p>`
      + (locked.length ? `<p class="vat-blocked" role="alert">Mở khóa tháng ${escape(locked.join(', '))} rồi mới lưu được.</p>` : '')
      + (preview.typed_rows ? `<label class="vat-typed"><input type="checkbox" name="confirm"${form.confirmTyped ? ' checked' : ''}> `
        + `Vẫn cộng VAT lên ${preview.typed_rows} dòng đã có khoản đúng bằng VAT. Khoản đó là VAT gõ tay thì khách bị tính hai lần: `
        + 'nên xóa khoản đó hoặc đặt tháng ấy Không VAT.</label>' : '');
  }
  function render() {
    const months = openMonths();
    const before = current(form.month);
    const same = form.base === before;
    const preview = form.preview;
    const blocked = same || !months.length || !preview || lockedMonths(preview).length > 0 || (preview.typed_rows > 0 && !form.confirmTyped);
    const change = same ? '<p class="fee-muted">Đang là lựa chọn này: không có gì để lưu.</p>' : form.error && !preview ? '' : previewHtml();
    dialog.innerHTML = `<div class="fee-panel vat-panel"><header><h2>VAT 8% của sổ</h2><button type="button" class="vat-close">Đóng</button></header>
      <form class="fee-panel-body vat-form">
      <p class="fee-muted">Cộng VAT vào từng chuyến, kể cả dòng sổ gốc, tròn từng chuyến. Không áp cho số dư đầu, điều chỉnh và phiếu
      thu. Tháng mà đơn giá đã gồm sẵn VAT thì để Không VAT.</p>
      ${months.length ? `<label class="vat-month">Áp từ tháng <select name="month">${months.map(month =>
        `<option value="${escape(month)}"${month === form.month ? ' selected' : ''}>${escape(monthLabel(month))}</option>`).join('')}</select></label>`
        : '<p role="alert">Không có tháng nào đang mở. Mở khóa tháng cần áp VAT trước.</p>'}
      <fieldset class="vat-base"><legend>Tính VAT</legend>${CHOICES.map(([value, text]) => `<label><input type="radio" name="base" value="${value}"`
        + `${value === form.base ? ' checked' : ''}> ${escape(text)}${value === before ? ' <span class="fee-muted">(đang dùng)</span>' : ''}</label>`).join('')}</fieldset>
      ${months.length ? change : ''}
      <p class="fee-error" role="alert">${escape(form.error)}</p>
      <div class="vat-actions"><button type="submit" class="vat-save"${blocked || form.saving ? ' disabled' : ''}>`
        + `${form.saving ? 'Đang lưu…' : 'Lưu'}</button></div></form></div>`;
  }
  // Đổi tháng hay cách tính: bỏ số cũ và lời xác nhận cũ, hỏi máy chủ số mới.
  async function ask() {
    const turn = ++asked;
    form.preview = null;
    form.confirmTyped = false;
    if (form.base === current(form.month) || !openMonths().length) return;
    try {
      const preview = await api.readVatPreview(`${form.month}-01`, form.base);
      if (!form || turn !== asked) return;
      form.preview = preview;
    } catch (problem) {
      if (!form || turn !== asked) return;
      form.error = problem.message;
    }
    redrawKeepingFocus();
  }
  function redrawKeepingFocus() {
    const name = dialog.contains(document.activeElement) ? document.activeElement.getAttribute('name') : null;
    render();
    if (name) dialog.querySelector(`[name="${name}"]${name === 'base' ? ':checked' : ''}`)?.focus();
  }
  function open() {
    const months = openMonths();
    const month = months.includes(today()) ? today() : months.at(-1) ?? today();
    form = { month, base: current(month), preview: null, confirmTyped: false, error: '', saving: false };
    dialog.hidden = false;
    render();
    dialog.querySelector('input[name="base"]:checked')?.focus();
  }
  function close() {
    form = null;
    dialog.hidden = true;
    dialog.innerHTML = '';
    // Trả tiêu điểm về nút VAT; nút không còn thấy được thì về nút ⋯.
    [root.querySelector('.vat-settings-open'), root.querySelector('.page-more > summary')]
      .find(element => element?.getClientRects().length > 0)?.focus();
  }
  async function save() {
    form.saving = true;
    form.error = '';
    render();
    const sent = { month: `${form.month}-01`, base: form.base, confirm_typed: form.confirmTyped };
    const result = await submit('bookVat', sent);
    const outcome = api.lastOutcome();
    if (outcome?.status === 'saved') { close(); return; }
    if (!form) return;
    form.saving = false;
    const message = result?.message || outcome?.result?.message || 'Chưa lưu được. Thử lại.';
    // Máy chủ từ chối (tháng vừa khóa, dòng vừa đổi): đọc lại số xem trước rồi mới cho bấm tiếp.
    const refreshed = ask();
    form.error = message;
    render();
    await refreshed;
  }
  root.addEventListener('click', event => {
    if (event.target.closest('.vat-settings-open')) open();
  });
  dialog?.addEventListener('click', event => {
    if (event.target.closest('.vat-close') || event.target === dialog) close();
  });
  dialog?.addEventListener('change', event => {
    if (!form) return;
    if (event.target.name === 'confirm') { form.confirmTyped = event.target.checked; redrawKeepingFocus(); return; }
    if (event.target.name === 'month') { form.month = event.target.value; form.base = current(form.month); }
    if (event.target.name === 'base') form.base = event.target.value;
    form.error = '';
    const waiting = ask();
    redrawKeepingFocus();
    return waiting;
  });
  dialog?.addEventListener('submit', event => {
    event.preventDefault();
    if (form && !form.saving) save();
  });
  dialog?.addEventListener('keydown', event => {
    if (event.key === 'Escape') close();
  });
};
