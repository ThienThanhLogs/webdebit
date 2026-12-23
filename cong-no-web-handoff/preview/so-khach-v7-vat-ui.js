/* Sổ khách V7 bản live — VAT 8% của sổ (VAT-SO-01/02, specs/v7-so-vat.md): nút trên thanh bảng chuyến và hộp đặt VAT.
 * Hộp có hai nửa: tháng nào (lưới tháng, bấm hay kéo như chọn ô Excel, ô nào đang tính VAT thì ghi "VAT") và tính trên khoản nào (đơn
 * giá, từng loại phụ phí có trong sổ, kèm số tiền của các tháng đang chọn). Ba nút Không, Đơn giá, Cả chuyến chỉ là cách tích nhanh.
 * Mọi số do máy chủ tính (GET /api/v7/books/vat/preview); trang không tự tính VAT. Khung, Đóng, Esc, nháp: CongNoModal loại `nhap`.
 *
 * Bộ khoản chịu VAT: { price, other, except }: đơn giá có chịu không; phụ phí nói chung có chịu không; `except` là các loại ngược với
 * `other`. Loại phụ phí thêm sau này theo `other`, nên không loại nào nằm ngoài lựa chọn của người dùng.
 *
 * Chọn nhiều tháng thì chỉ khoản nào vừa bấm mới đổi; khoản khác ở tháng nào giữ nguyên như tháng đó đang đặt. */
(window.SoKhachV7LiveParts ??= {}).vat = ctx => {
  'use strict';
  const { root, api, escape, monthLabel, submit } = ctx;
  const { money } = CongNoFormat;
  const NONE = { price: false, other: false, except: [] };
  let form = null;   // { months: Set, later, preset, ticks: Map(khoản → chịu VAT), anchor, answer, saveError, saving, body, box, due, saveButton }
  let asked = 0, timer = 0;
  const data = () => ctx.snapshot ?? {};
  const key = value => String(value ?? '').slice(0, 7);
  const today = () => key(data().today_month);
  // ---- Bộ khoản chịu VAT ----
  const presets = () => [['none', 'Không', NONE], ['price', 'Đơn giá', { price: true, other: false, except: [] }],
    ['row', 'Cả chuyến', { price: true, other: true, except: [...(data().vat_exempt ?? [])] }]];
  const same = (a, b) => a.price === b.price && a.other === b.other && [...a.except].sort().join() === [...b.except].sort().join();
  const taxes = set => set.price || set.other || set.except.length > 0;
  const nameOf = set => presets().find(([, , preset]) => same(preset, set))?.[1] ?? 'Tự chọn';
  // Cài đặt đang dùng của một tháng: mốc cuối có from_month ≤ tháng.
  function setAt(month) {
    let best = null;
    for (const row of data().vat ?? []) if (key(row.from_month) <= month && (!best || key(row.from_month) >= key(best.from_month))) best = row;
    if (!best) return NONE;
    // Máy chủ hiện còn trả cách tính cũ (`base`) chứ chưa trả bộ khoản.
    if (best.price === undefined) return presets().find(([base]) => base === best.base)?.[2] ?? NONE;
    return { price: best.price, other: best.other, except: [...best.except] };
  }
  const isTaxed = (set, id) => set.other !== set.except.includes(id);
  const ticked = (set, id) => (id === 'price' ? set.price : id === 'other' ? set.other : isTaxed(set, Number(id)));
  // Đổi một khoản. Đổi "loại phí thêm sau này" thì các loại đang thấy trong danh sách giữ nguyên.
  function withTick(set, id, on) {
    if (ticked(set, id) === on) return set;
    if (id === 'price') return { ...set, price: on };
    if (id !== 'other') return { ...set, except: set.except.includes(Number(id)) ? set.except.filter(type => type !== Number(id)) : [...set.except, Number(id)] };
    const seen = new Set([...set.except, ...(form.answer?.items ?? []).map(item => Number(item.key)).filter(Number.isInteger)]);
    return { ...set, other: on, except: [...seen].filter(type => isTaxed(set, type) !== on) };
  }
  // Cài đặt của một tháng sau khi lưu: nút chọn nhanh thay cả bộ, rồi tới từng ô vừa bấm.
  const LATER = '9999-12';
  const nextSet = month => [...form.ticks].reduce((set, [id, on]) => withTick(set, id, on),
    form.preset ? presets().find(([base]) => base === form.preset)[2] : setAt(month));
  const chosen = () => [...form.months, ...(form.later ? [LATER] : [])];
  const willChange = () => chosen().some(month => !same(setAt(month), nextSet(month)));
  // ---- Tháng ----
  // Tháng chọn được: tháng hiện tại và các tháng cũ của sổ (khóa tháng không chặn người, BO-KHOA-THANG-01).
  function pickMonths() {
    const keys = new Set([today(), ...(data().months ?? []).map(row => key(row.month))]);
    return [...keys].filter(month => month && month <= today()).sort();
  }
  const short = month => `T${Number(month.slice(5, 7))}`;
  // "T12/2026", "T6 – T11/2026", "T12/2025 – T3/2026"; không liền nhau thì đếm: "4 tháng".
  function saySelection() {
    const all = pickMonths(), picked = all.filter(month => form.months.has(month)), first = picked[0], last = picked.at(-1);
    if (!first) return 'các tháng sau';
    if (picked.length === 1) return `T${monthLabel(first)}`;
    if (all.indexOf(last) - all.indexOf(first) !== picked.length - 1) return `${picked.length} tháng`;
    return `${first.slice(0, 4) === last.slice(0, 4) ? short(first) : `T${monthLabel(first)}`} – T${monthLabel(last)}`;
  }
  ctx.busyChecks.push(() => form !== null);

  // Nút VAT trên thanh chuyến: nền xanh là tháng đang xem có tính VAT (THANH-CHUYEN-01).
  ctx.vatSetting = () => {
    const month = ctx.shownMonthKey(data()), set = setAt(month), name = escape(nameOf(set)), label = escape(monthLabel(month));
    return `<button class="vat-settings-open${taxes(set) ? ' is-on' : ''}" aria-haspopup="dialog" aria-label="VAT 8%: ${name} (tháng ${label})" data-tip="VAT 8%: ${name}\nTháng ${label}">`
      + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.6"/><circle cx="17" cy="17" r="2.6"/></svg></button>';
  };

  // Lưới tháng: mỗi năm một khối bốn cột, năm mới ở trên; hàng không có tháng nào của sổ thì bỏ.
  function gridHtml() {
    const all = new Set(pickMonths()), years = [...new Set([...all].map(month => month.slice(0, 4)))].reverse();
    return years.map(year => {
      const months = Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, '0')}`);
      const rows = [0, 4, 8].map(from => months.slice(from, from + 4)).filter(row => row.some(month => all.has(month)));
      return `<button type="button" class="vat-year" data-year="${year}" >Cả năm ${year}</button><div class="vat-grid">${rows.flat().map(month => {
        if (!all.has(month)) return `<span class="vat-month is-none" aria-hidden="true">${short(month)}</span>`;
        const on = taxes(setAt(month));
        return `<button type="button" class="vat-month${on ? ' is-taxed' : ''}" role="option" data-month="${month}" aria-label="Tháng ${monthLabel(month)}, VAT: ${escape(nameOf(setAt(month)))}">${short(month)}${on ? '<small>VAT</small>' : ''}</button>`;
      }).join('')}</div>`;
    }).join('');
  }
  function buildBody() {
    const body = document.createElement('div');
    body.className = 'vat-box';
    body.innerHTML = `<textarea name="vat" hidden></textarea>
      <section class="vat-when"><h3>Tháng <small>Kéo để chọn nhiều tháng</small></h3>
        <div class="vat-months" role="listbox" aria-multiselectable="true" aria-label="Tháng áp dụng">${gridHtml()}</div>
        <label class="vat-later"><input type="checkbox"> Cả các tháng sau ${monthLabel(today())}</label></section>
      <section class="vat-what"><h3>Tính VAT trên</h3>
        <div class="vat-presets" role="group" aria-label="Chọn nhanh">${presets().map(([base, name]) => `<button type="button" data-preset="${base}">${name}</button>`).join('')}</div>
        <p class="vat-heads"><span>Khoản</span><span class="vat-span"></span></p>
        <div class="vat-items"></div>
        <p class="vat-total"><b>VAT 8%</b><span></span></p>
        <label class="entry-ask vat-typed" hidden><input type="checkbox"><b>Vẫn cộng VAT</b><small></small></label></section>`;
    return body;
  }
  const debt = value => (String(value ?? '').startsWith('-') ? `Khách dư ${money(String(value).slice(1))}` : money(value));
  const change = (before, after, moved) => `${before}${moved && before !== after ? `<span class="cn-sr"> sau khi lưu: </span><i aria-hidden="true">→</i><b>${after}</b>` : ''}`;

  function paint() {
    const { body, months, later, answer } = form, sets = chosen().map(nextSet), uniform = sets.length > 0 && sets.every(item => same(item, sets[0]));
    const $ = selector => body.querySelector(selector);
    for (const cell of body.querySelectorAll('.vat-month[data-month]')) {
      cell.setAttribute('aria-selected', months.has(cell.dataset.month));
      cell.tabIndex = cell.dataset.month === form.anchor ? 0 : -1;
    }
    $('.vat-later input').checked = later;
    for (const button of body.querySelectorAll('[data-preset]')) {
      button.setAttribute('aria-pressed', uniform && same(presets().find(([base]) => base === button.dataset.preset)[2], sets[0]));
    }
    $('.vat-span').textContent = `Tiền ${saySelection()}`;
    // Danh sách khoản do máy chủ trả; đổi tích thì chỉ đổi ô tích, không vẽ lại (giữ tiêu điểm).
    if (answer?.items && form.drawn !== answer) {
      form.drawn = answer;
      const focused = document.activeElement?.closest?.('.vat-item')?.dataset.item;
      $('.vat-items').innerHTML = answer.items.map(item => `<label class="vat-item" data-item="${item.key}"><input type="checkbox"><span>${escape(item.name)}${item.note ? `<small>${escape(item.note)}</small>` : ''}</span>`
        + `<span class="vat-money">${item.amount_vnd === null ? '' : money(item.amount_vnd)}</span></label>`).join('');
      if (focused) $(`.vat-item[data-item="${focused}"] input`)?.focus();
    }
    for (const row of body.querySelectorAll('.vat-item')) {
      const id = row.dataset.item;
      const box = row.querySelector('input'), count = sets.filter(set => ticked(set, id)).length;
      box.checked = count > 0 && count === sets.length;
      box.indeterminate = count > 0 && count < sets.length;   // các tháng đang chọn đặt khác nhau; bấm vào thì tích cho mọi tháng
    }
    const moved = willChange(), ready = answer?.months && answer.state === stateText();
    body.classList.toggle('is-waiting', !ready && !answer?.error);
    if (ready || !answer) $('.vat-total span').innerHTML = answer ? change(money(answer.vat_before_vnd), money(answer.vat_after_vnd), moved) : '…';
    const typed = ready && moved ? answer.typed_rows : 0;
    $('.vat-typed').hidden = !typed;
    if (typed) $('.vat-typed small').textContent = `${typed} chuyến đã có khoản phụ phí đúng bằng 8% đơn giá. Nếu đó là VAT gõ tay thì khách bị tính hai lần.`;
    $('textarea').value = stateText();
    if (!form.box) return;
    if (ready) form.due.innerHTML = `<small>Còn nợ hiện tại</small><span>${change(debt(answer.total_before_vnd), debt(answer.total_after_vnd), moved)}</span>`;
    form.saveButton.disabled = form.saving || !ready || !moved || (typed > 0 && !$('.vat-typed input').checked);
    form.box.error(form.saveError || answer?.error || '');
  }
  const stateText = () => JSON.stringify([[...form.months].sort(), form.later, form.preset, [...form.ticks].sort()]);
  const wanted = () => ({ months: [...form.months].sort().map(month => `${month}-01`), later: form.later, preset: form.preset,
    on: [...form.ticks].filter(([, on]) => on).map(([id]) => id).sort(), off: [...form.ticks].filter(([, on]) => !on).map(([id]) => id).sort() });
  function ask(wait = 0) {
    const turn = ++asked, state = stateText();
    form.saveError = '';
    form.body.querySelector('.vat-typed input').checked = false;
    clearTimeout(timer);
    paint();
    timer = setTimeout(async () => {
      if (!form || turn !== asked) return;
      const answer = await api.readVatPreview(wanted()).catch(problem => ({ error: problem.message }));
      if (!form || turn !== asked) return;
      form.answer = { ...answer, state };
      paint();
    }, wait);
  }

  // ---- Chọn tháng như ô Excel: bấm là chọn một, kéo hay Shift là chọn dãy, Ctrl là thêm bớt từng tháng. ----
  function choose(months, anchor = form.anchor) {
    form.months = new Set(months);
    form.anchor = anchor;
    form.later = form.months.has(today());
    ask(120);
  }
  function chooseTo(month) {
    const all = pickMonths(), [from, to] = [all.indexOf(form.anchor), all.indexOf(month)].sort((a, b) => a - b);
    choose(all.slice(from, to + 1));
  }
  function wire(body) {
    let dragging = false;
    const cellAt = event => document.elementFromPoint(event.clientX, event.clientY)?.closest?.('.vat-month[data-month]');
    const grid = body.querySelector('.vat-months');
    grid.addEventListener('pointerdown', event => {
      const cell = event.target.closest('.vat-month[data-month]');
      if (!cell || event.button !== 0 || form.saving) return;
      const month = cell.dataset.month;
      if (event.shiftKey) { chooseTo(month); return; }
      if (event.ctrlKey || event.metaKey) {
        const next = new Set(form.months);
        if (!next.delete(month)) next.add(month);
        if (next.size) choose(next, next.has(month) ? month : form.anchor);
        return;
      }
      choose([month], month);
      dragging = true;
      grid.setPointerCapture(event.pointerId);
    });
    grid.addEventListener('pointermove', event => {
      const cell = dragging && cellAt(event);
      if (cell && cell.dataset.month !== form.dragTo) { form.dragTo = cell.dataset.month; chooseTo(form.dragTo); }
    });
    for (const name of ['pointerup', 'pointercancel']) grid.addEventListener(name, () => { dragging = false; form.dragTo = null; });
    grid.addEventListener('click', event => {
      const year = event.target.closest('.vat-year')?.dataset.year;
      const months = year && pickMonths().filter(month => month.startsWith(year));
      if (months) choose(months, months.at(-1));
    });
    grid.addEventListener('keydown', event => {
      const cell = event.target.closest('.vat-month'), step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 }[event.key];
      if (!cell || !step) return;
      event.preventDefault();
      // Đi theo ô trên lưới; gặp tháng sổ không có thì bước tiếp cùng hướng, hết sổ thì đứng yên.
      const all = pickMonths(), order = month => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)), first = order(all[0]), last = order(all.at(-1));
      let at = order(cell.dataset.month) + step, month;
      for (; !month && at >= first && at <= last; at += step) month = all.find(item => order(item) === at);
      if (!month) return;
      if (event.shiftKey) chooseTo(month); else choose([month], month);
      const target = body.querySelector(`.vat-month[data-month="${month}"]`);
      target.tabIndex = 0;
      target.focus();
    });
    body.addEventListener('click', event => {
      const preset = event.target.closest('[data-preset]')?.dataset.preset;
      if (!preset) return;
      form.preset = preset;
      form.ticks.clear();
      ask();
    });
    body.addEventListener('change', event => {
      const box = event.target;
      if (box.closest('.vat-typed')) { paint(); return; }
      if (box.closest('.vat-later')) { form.later = box.checked; ask(); return; }
      const id = box.closest('.vat-item')?.dataset.item;
      if (!id) return;
      form.ticks.set(id, box.checked);
      ask(120);
    });
    // Nháp của khung chung đi qua một ô ẩn chứa cả lựa chọn.
    body.querySelector('textarea').addEventListener('input', event => {
      const [months, later, preset, ticks] = JSON.parse(event.target.value);
      Object.assign(form, { months: new Set(months), later, preset, ticks: new Map(ticks), anchor: months.at(-1) ?? today() });
      if (form.box) { ask(); body.querySelector('.vat-month[tabindex="0"]')?.focus(); }
    });
  }

  function open() {
    if (form) return;
    // Mở đúng tháng đang xem: nút VAT cũng nói về tháng đó.
    const all = pickMonths(), shown = ctx.shownMonthKey(data()), month = all.includes(shown) ? shown : today();
    form = { months: new Set([month]), later: month === today(), preset: null, ticks: new Map(), anchor: month, answer: null, saveError: '', saving: false,
      body: buildBody(), box: null };
    paint();
    form.body.querySelector(`.vat-month[data-month="${month}"]`).setAttribute('autofocus', '');
    wire(form.body);
    const box = CongNoModal.open({ kind: 'nhap', title: 'VAT 8%', wide: true, draftKey: `vat:${data().customer_id ?? ''}`, body: form.body,
      hasDraft: () => willChange(),   // mới chọn tháng để xem thì chưa có gì để giữ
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
    ask();
  }
  async function save() {
    const { box, body } = form, sent = { ...wanted(), confirm_typed: body.querySelector('.vat-typed input').checked };
    const sets = chosen().map(nextSet), name = sets.every(set => same(set, sets[0])) ? nameOf(sets[0]) : 'Tự chọn';
    const text = `Đã lưu VAT 8% cho ${saySelection()}${form.later && form.months.size ? ' và các tháng sau' : ''}${name === 'Tự chọn' ? '' : `: ${name}`}.`;
    form.saving = true;
    paint();
    body.inert = true;
    box.busy(true);
    const result = await submit('bookVat', sent);
    const outcome = api.lastOutcome();
    if (outcome?.status === 'saved') {
      box.done();
      window.CongNoThongBao?.show(text, { kind: 'ok' });
      return;
    }
    form.saving = false;
    body.inert = false;
    box.busy(false);
    ask();   // máy chủ từ chối (dòng vừa đổi): đọc lại số rồi mới cho bấm tiếp
    // Mất mạng giữa chừng: chưa biết đã ghi hay chưa. Nút Thử lại (gửi đúng lệnh cũ, không ghi hai lần) nằm ở đầu sổ, sau hộp này.
    form.saveError = outcome?.status === 'unknown' ? 'Chưa rõ đã lưu chưa. Đóng hộp này rồi bấm Thử lại ở đầu sổ.'
      : result?.message || outcome?.result?.message || 'Chưa lưu được. Thử lại.';
    paint();
  }
  root.addEventListener('click', event => { if (event.target.closest('.vat-settings-open')) open(); });
};
