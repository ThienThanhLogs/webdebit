/* Sổ khách V7 bản live — VAT 8% của sổ (VAT-SO-01/02, specs/v7-so-vat.md): nút trên thanh bảng chuyến và hộp đặt mốc VAT.
 * Hộp đọc từ trên xuống như một câu: từ tháng nào đến hết tháng nào, tính trên gì, ra bao nhiêu tiền VAT, còn nợ trước → sau cạnh nút
 * Lưu. Ba cách tính hiện số cùng lúc nên so được mà không phải lưu thử. Mọi số do máy chủ tính (GET /api/v7/books/vat/preview, cùng
 * phép với lệnh ghi); trang không tự tính VAT. Khung, nháp, Đóng, Esc: CongNoModal loại `nhap`. Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).vat = ctx => {
  'use strict';
  const { root, model, api, escape, monthLabel, submit } = ctx;
  const CHOICES = [['none', 'Không VAT', 'Cả khi đơn giá đã gồm sẵn VAT'],
    ['price', 'Trên đơn giá', 'Không tính trên phụ phí'],
    ['row', 'Trên cả chuyến', 'Đơn giá + phụ phí, trừ Bảo hiểm và Cước tàu trả hộ']];
  const NAMES = Object.fromEntries(CHOICES.map(([base, name]) => [base, name]));
  const { money } = CongNoFormat;
  let form = null;   // { month, base, previews: { cơ sở: số xem trước | { error } }, saveError, saving, body, box }
  let asked = 0;     // lượt hỏi số mới nhất: câu trả lời của tháng cũ về sau thì bỏ
  const data = () => ctx.snapshot ?? {};
  const key = value => String(value ?? '').slice(0, 7);
  const current = month => model.vatAt(data().vat, month) ?? 'none';
  // Tháng chọn được, mới nhất trước: tháng hiện tại và các tháng cũ của sổ (khóa tháng không chặn người, BO-KHOA-THANG-01).
  function pickMonths() {
    const today = key(data().today_month), keys = new Set([today, ...(data().months ?? []).map(row => key(row.month))]);
    return [...keys].filter(month => month && (!today || month <= today)).sort().reverse();
  }
  // Mốc kế tiếp của sổ sau một tháng: cài đặt mới chỉ đổi tới trước mốc đó.
  const nextMark = month => (data().vat ?? []).map(row => key(row.from_month)).filter(from => from > month).sort()[0] ?? null;
  const monthBefore = month => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
  const range = month => { const next = nextMark(month); return next ? `đến hết ${monthLabel(monthBefore(next))}` : 'trở đi'; };
  // Tạm dừng tự cập nhật khi hộp đang mở, để số trước → sau không cũ đi dưới tay.
  ctx.busyChecks.push(() => form !== null);

  // Nút VAT trên thanh chuyến (SO-GON-06 sửa đổi 4/12/2026, soát UX 17/12/2026 mục 6): nút nền xanh là tháng đang xem có
  // tính VAT (bảng cũng có cột VAT 8%); mức và tháng ở chú thích (THANH-CHUYEN-01).
  ctx.vatSetting = () => {
    const month = ctx.shownMonthKey(data()), base = current(month), name = base === 'none' ? 'Không' : NAMES[base];
    return `<button class="vat-settings-open${base === 'none' ? '' : ' is-on'}" aria-haspopup="dialog" aria-label="VAT 8%: ${escape(name)} (tháng ${escape(monthLabel(month))})" data-tip="VAT 8%: ${escape(name)}\nTháng ${escape(monthLabel(month))}">`
      + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.6"/><circle cx="17" cy="17" r="2.6"/></svg></button>';
  };

  // Danh sách tháng nhóm theo cách tính đang dùng, nên mở ra là thấy sổ đã đặt VAT những tháng nào. Cả sổ một cách tính thì không nhóm.
  function monthOptions(months, picked) {
    const groups = [];
    for (const month of months) {
      const base = current(month);
      if (groups.at(-1)?.base !== base) groups.push({ base, months: [] });
      groups.at(-1).months.push(`<option value="${escape(month)}"${month === picked ? ' selected' : ''}>${escape(monthLabel(month))}</option>`);
    }
    return groups.map(group => (groups.length > 1 ? `<optgroup label="${escape(NAMES[group.base])}">${group.months.join('')}</optgroup>` : group.months.join(''))).join('');
  }
  function buildBody(months, month, base) {
    const body = document.createElement('div');
    body.className = 'vat-box';
    body.innerHTML = `<p class="vat-when"><label>Từ tháng <select class="cn-input" name="month">${monthOptions(months, month)}</select></label> <span class="vat-until"></span></p>
      <p class="vat-next" hidden></p>
      <div class="vat-choices" role="radiogroup" aria-label="Cách tính VAT"><p class="vat-heads" aria-hidden="true"><span>Tính VAT</span><span>Tiền VAT</span></p>${CHOICES.map(([value, name, hint]) =>
        `<label class="vat-choice"><input type="radio" name="base" value="${value}"${value === base ? ' checked' : ''}><b>${name}</b><span class="cn-tag is-info" hidden>Đang dùng</span>`
        + `<span class="vat-money" data-base="${value}"></span><small>${hint}</small></label>`).join('')}</div>
      <label class="entry-ask vat-typed" hidden><input type="checkbox"><b>Vẫn cộng VAT</b><small></small></label>
      <details class="vat-months" hidden><summary></summary><table><thead><tr><th>Tháng</th><th>Chuyến</th><th>VAT trước</th><th>VAT sau</th></tr></thead><tbody></tbody></table></details>
      <p class="vat-none" hidden>Chưa có chuyến nào đổi số. Chuyến nhập sau sẽ tính theo mục này.</p>`;
    return body;
  }
  // Còn nợ trước → sau đứng cạnh nút Lưu, ngoài phần cuộn. Khách dư nói bằng chữ như đầu sổ.
  const debt = value => (String(value ?? '').startsWith('-') ? `Khách dư ${money(String(value).slice(1))}` : money(value));

  function paint() {
    const { month, base, previews, body, box } = form;
    const $ = selector => body.querySelector(selector);
    const show = (node, on) => { node.hidden = !on; };
    const before = current(month), next = nextMark(month), picked = previews[base];
    const preview = picked && !picked.error ? picked : null;
    const good = Object.values(previews).find(item => !item.error);
    $('.vat-until').textContent = range(month);
    show($('.vat-next'), next);
    $('.vat-next').textContent = next ? `Từ ${monthLabel(next)} sổ đã đặt riêng: ${NAMES[current(next)]}` : '';
    for (const choice of body.querySelectorAll('.vat-choice')) {
      const value = choice.querySelector('input').value, item = value === before ? good : previews[value];
      show(choice.querySelector('.cn-tag'), value === before);
      choice.querySelector('.vat-money').textContent = item && !item.error
        ? money(CongNoFormat.sum(item.months.map(row => (value === before ? row.vat_before_vnd : row.vat_after_vnd))))
        : Object.keys(previews).length === CHOICES.length - 1 ? CongNoFormat.BLANK : '…';
    }
    const typed = preview?.months.filter(row => row.typed_rows > 0) ?? [];
    show($('.vat-typed'), typed.length);
    $('.vat-typed small').textContent = typed.length ? `${preview.typed_rows} chuyến đã có khoản phụ phí đúng bằng 8% đơn giá (tháng ${typed.map(row => monthLabel(key(row.month))).join(', ')}). `
      + 'Nếu đó là VAT gõ tay thì khách bị tính hai lần.' : '';
    // Từng tháng chỉ cần khi số đổi không nằm gọn trong tháng đang chọn.
    const changed = preview?.months.filter(row => row.vat_before_vnd !== row.vat_after_vnd) ?? [];
    const many = changed.length > 1 || (changed.length === 1 && key(changed[0].month) !== month);
    show($('.vat-months'), many);
    if (many) {
      $('.vat-months summary').textContent = changed.length > 1 ? `Xem ${changed.length} tháng thay đổi` : `Xem tháng thay đổi: ${monthLabel(key(changed[0].month))}`;
      $('.vat-months tbody').innerHTML = changed.map(row => `<tr><td>${escape(monthLabel(key(row.month)))}</td><td>${row.web_rows + row.legacy_rows}</td>`
        + `<td>${money(row.vat_before_vnd)}</td><td>${money(row.vat_after_vnd)}</td></tr>`).join('');
    }
    show($('.vat-none'), preview && !changed.length);
    if (!box) return;   // hộp đang dựng lại nháp: chưa có chân hộp
    const { due, saveButton } = form;
    due.innerHTML = `<small>Còn nợ hiện tại</small><span>${debt(preview?.total_before_vnd ?? data().total_outstanding_vnd)}`
      + `${base === before || picked?.error ? '' : `<span class="cn-sr"> sau khi lưu: </span><i aria-hidden="true">→</i><b>${preview ? debt(preview.total_after_vnd) : '…'}</b>`}</span>`;
    saveButton.disabled = form.saving || !preview || (typed.length > 0 && !$('.vat-typed input').checked);
    box.error(form.saveError || picked?.error || (base === before ? Object.values(previews).find(item => item.error)?.error : '') || '');
  }
  // Hỏi máy chủ số của hai cách tính chưa dùng ở tháng đang chọn; số của cách đang dùng là phần "trước" của chính hai câu trả lời đó.
  async function load() {
    const turn = ++asked, { month } = form;
    form.previews = {};
    form.body.querySelector('.vat-typed input').checked = false;
    paint();
    await Promise.all(CHOICES.filter(([base]) => base !== current(month)).map(async ([base]) => {
      const answer = await api.readVatPreview(`${month}-01`, base).catch(problem => ({ error: problem.message }));
      if (!form || turn !== asked) return;
      form.previews[base] = answer;
      paint();
    }));
  }
  function changed(event) {
    const { name, value } = event.target;
    if (!form) return;
    if (name === 'month') {
      form.month = value;
      form.base = current(value);
      form.body.querySelector(`[name="base"][value="${form.base}"]`).checked = true;
    } else if (name === 'base') {
      if (!event.target.checked) return;
      form.base = value;
      form.body.querySelector('.vat-typed input').checked = false;   // lời xác nhận chỉ cho cách tính đã đọc cảnh báo
    }
    if (!form.box) return;   // hộp đang điền lại nháp: open() hỏi số một lần sau cùng
    form.saveError = '';
    if (name === 'month' || form.previews[form.base]?.error) load(); else paint();
  }
  function open() {
    if (form) return;
    // Mở đúng tháng đang xem: nút VAT cũng nói về tháng đó.
    const months = pickMonths(), shown = ctx.shownMonthKey(data()), month = months.includes(shown) ? shown : months[0];
    const body = buildBody(months, month, current(month));
    form = { month, base: current(month), previews: {}, saveError: '', saving: false, body, box: null };
    body.addEventListener('change', changed);
    const list = body.querySelector('.vat-months');
    list.addEventListener('toggle', () => { if (list.open) list.scrollIntoView({ block: 'nearest' }); });
    const box = CongNoModal.open({ kind: 'nhap', title: 'VAT 8% của sổ', draftKey: `vat:${data().customer_id ?? ''}`, body,
      // Chỉ đổi tháng để xem thì chưa có gì để giữ.
      hasDraft: () => form.base !== current(form.month),
      actions: [{ label: 'Lưu', primary: true, run: save }],
      onClose: () => {
        form = null;
        // Sổ vẽ lại sau khi lưu thì nút cũ không còn: tìm nút VAT mới; nút không thấy được thì về nút ⋯.
        [root.querySelector('.vat-settings-open'), root.querySelector('.page-more > summary')].find(element => element?.getClientRects().length > 0)?.focus();
      } });
    const due = document.createElement('p');
    due.className = 'vat-due';
    due.setAttribute('role', 'status');
    const saveButton = box.el.querySelector('.cn-dialog-foot .is-primary');
    saveButton.before(due);
    Object.assign(form, { box, due, saveButton });
    load();
  }
  async function save() {
    const { box, month, base, body } = form;
    form.saving = true;
    form.saveError = '';
    paint();
    body.inert = true;
    box.busy(true);
    const result = await submit('bookVat', { month: `${month}-01`, base, confirm_typed: body.querySelector('.vat-typed input').checked });
    const outcome = api.lastOutcome();
    if (outcome?.status === 'saved') {
      const text = `Đã lưu VAT 8%: ${NAMES[base]}, từ ${monthLabel(month)} ${range(month)}.`;
      box.done();
      window.CongNoThongBao?.show(text, { kind: 'ok' });
      return;
    }
    form.saving = false;
    body.inert = false;
    box.busy(false);
    // Mất mạng giữa chừng: chưa biết đã ghi hay chưa. Nút Thử lại (gửi đúng lệnh cũ, không ghi hai lần) nằm ở đầu sổ, sau hộp này.
    form.saveError = outcome?.status === 'unknown' ? 'Chưa rõ đã lưu chưa. Đóng hộp này rồi bấm Thử lại ở đầu sổ.'
      : result?.message || outcome?.result?.message || 'Chưa lưu được. Thử lại.';
    load();   // máy chủ từ chối (dòng vừa đổi): đọc lại số rồi mới cho bấm tiếp
  }
  root.addEventListener('click', event => { if (event.target.closest('.vat-settings-open')) open(); });
};
