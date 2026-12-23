/* Sổ khách V7 bản live — VAT của sổ (VAT-SO-01/02, specs/v7-so-vat.md): nút trên thanh bảng chuyến và hộp đặt VAT.
 * Mỗi tháng có một bộ { rate, price, other, except }: mức VAT 8 hay 10 (%); đơn giá có chịu không; phụ phí nói chung có chịu không; `except` là các
 * loại ngược với `other`. Loại phụ phí thêm sau này theo `other`, nên không loại nào nằm ngoài lựa chọn của người dùng.
 * Hộp là một bảng khoản × tháng, mỗi ô là có hay không: bấm hay kéo qua ô như Excel. Hàng đầu là mức VAT của từng tháng.
 * Danh sách khoản và số chuyến có thể tính VAT hai lần do máy chủ trả (GET /api/v7/books/vat/preview). Khung, Đóng, Esc, nháp: CongNoModal loại `nhap`. */
(window.SoKhachV7LiveParts ??= {}).vat = ctx => {
  'use strict';
  const { root, api, escape, monthLabel, submit } = ctx;
  const RATE = 8, HIGH = 10;   // 8% là mức giảm tới hết 31/12/2026 (NQ 204/2025/QH15), mức thường là 10%
  const NONE = { rate: RATE, price: false, other: false, except: [] };
  const LATER = 'later';   // các tháng sau tháng hiện tại
  let form = null;   // { next: Map(tháng → bộ khoản mới), month, answer, saveError, saving, body, box, saveButton }
  let asked = 0, timer = 0;
  const data = () => ctx.snapshot ?? {};
  const key = value => String(value ?? '').slice(0, 7);
  const today = () => key(data().today_month);
  // ---- Bộ khoản chịu VAT ----
  const presets = () => [['none', 'Không', NONE], ['price', 'Đơn giá', { ...NONE, price: true }],
    ['row', 'Cả chuyến', { ...NONE, price: true, other: true, except: [...(data().vat_exempt ?? [])] }]];
  const same = (a, b) => a.rate === b.rate && a.price === b.price && a.other === b.other && [...a.except].sort().join() === [...b.except].sort().join();
  const taxes = set => set.price || set.other || set.except.length > 0;
  const nameOf = set => presets().find(([, , preset]) => same({ ...preset, rate: set.rate }, set))?.[1] ?? 'Tự chọn';
  // Cài đặt đang dùng của một tháng: mốc cuối có from_month ≤ tháng.
  function setAt(month) {
    const at = month === LATER ? '9999-12' : month;
    let best = null;
    for (const row of data().vat ?? []) if (key(row.from_month) <= at && (!best || key(row.from_month) >= key(best.from_month))) best = row;
    if (!best) return NONE;
    // Máy chủ hiện còn trả cách tính cũ (`base`) chứ chưa trả bộ khoản.
    const rate = Number(best.rate_pct ?? RATE);
    if (best.price === undefined) return { ...(presets().find(([base]) => base === best.base)?.[2] ?? NONE), rate };
    return { rate, price: best.price, other: best.other, except: [...best.except] };
  }
  const nextAt = month => form.next.get(month) ?? setAt(month);
  const put = (month, set) => { if (same(set, setAt(month))) form.next.delete(month); else form.next.set(month, set); };
  // Hàng Mức VAT đi cùng một cách bấm với các khoản: "có" là 10%, "không" là 8%.
  const ticked = (set, id) => (id === 'rate' ? set.rate === HIGH : id === 'price' ? set.price : id === 'other' ? set.other : set.other !== set.except.includes(Number(id)));
  const items = () => form.answer?.items ?? [];
  const rows = () => [{ key: 'rate', name: 'Mức VAT', note: 'bấm để đổi' }, ...items()];
  // Đổi một khoản, khoản khác giữ nguyên. Đổi "phí mới sau này" thì các loại đã có trong sổ và các loại mặc định không chịu VAT đứng yên.
  function withTick(set, id, on) {
    if (ticked(set, id) === on) return set;
    if (id === 'rate') return { ...set, rate: on ? HIGH : RATE };
    if (id === 'price') return { ...set, price: on };
    if (id !== 'other') return { ...set, except: set.except.includes(Number(id)) ? set.except.filter(type => type !== Number(id)) : [...set.except, Number(id)] };
    const seen = new Set([...set.except, ...(data().vat_exempt ?? []), ...items().map(item => Number(item.key)).filter(Number.isInteger)]);
    return { ...set, other: on, except: [...seen].filter(type => ticked(set, type) !== on) };
  }
  // ---- Tháng ----
  // Tháng hiện tại và các tháng cũ của sổ (khóa tháng không chặn người, BO-KHOA-THANG-01).
  function pickMonths() {
    const keys = new Set([today(), ...(data().months ?? []).map(row => key(row.month))]);
    return [...keys].filter(month => month && month <= today()).sort();
  }
  const short = month => `T${Number(month.slice(5, 7))}`;
  // "T12/2026", "T6 – T11/2026", "T12/2025 – T3/2026"; không liền nhau thì đếm: "4 tháng".
  function sayMonths(list) {
    const all = pickMonths(), picked = all.filter(month => list.includes(month)), first = picked[0], last = picked.at(-1);
    if (!first) return 'các tháng sau';
    const more = list.includes(LATER) ? ' và các tháng sau' : '';
    if (picked.length === 1) return `T${monthLabel(first)}${more}`;
    if (all.indexOf(last) - all.indexOf(first) !== picked.length - 1) return `${picked.length} tháng${more}`;
    return `${first.slice(0, 4) === last.slice(0, 4) ? short(first) : `T${monthLabel(first)}`} – T${monthLabel(last)}${more}`;
  }
  ctx.busyChecks.push(() => form !== null);

  // Nút VAT trên thanh chuyến: nền xanh là tháng đang xem có tính VAT (THANH-CHUYEN-01).
  ctx.vatSetting = () => {
    const month = ctx.shownMonthKey(data()), set = setAt(month), name = escape(nameOf(set)), label = escape(monthLabel(month));
    return `<button class="vat-settings-open${taxes(set) ? ' is-on' : ''}" aria-haspopup="dialog" aria-label="VAT ${set.rate}%: ${name} (tháng ${label})" data-tip="VAT ${set.rate}%: ${name}\nTháng ${label}">`
      + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.6"/><circle cx="17" cy="17" r="2.6"/></svg></button>';
  };
  const stateText = () => JSON.stringify([...form.next].sort());
  const ready = () => Boolean(form.answer?.items) && form.answer.state === stateText();

  // ---- Bảng khoản × tháng ----
  const columns = () => [...pickMonths(), LATER];
  function tableHtml() {
    const months = pickMonths(), years = [...new Set(months.map(month => month.slice(0, 4)))];
    // Tháng đầu của mỗi năm và cột "Về sau" có vạch đậm bên trái.
    const edge = month => (month === LATER || month === months.find(item => item.slice(0, 4) === month.slice(0, 4)) ? ' class="is-edge"' : '');
    const head = columns().map(month => `<th scope="col"${edge(month)}><button type="button" tabindex="-1" data-col="${month}"${month === form.month ? ' aria-current="true"' : ''}>${month === LATER ? 'Về sau' : short(month)}</button></th>`).join('');
    // Tên hàng Mức VAT không bấm được: bấm nhầm là đổi mức của mọi tháng cũ.
    const body = rows().map(item => `<tr><th scope="row">${item.key === 'rate' ? escape(item.name) : `<button type="button" tabindex="-1" data-row="${item.key}">${escape(item.name)}</button>`}${item.note ? `<small>${escape(item.note)}</small>` : ''}</th>${
      columns().map(month => `<td${edge(month)}><button type="button" class="vat-cell${item.key === 'rate' ? ' vat-rate' : ''}" tabindex="-1" data-month="${month}" data-item="${item.key}" aria-label="${escape(item.name)}, ${
        month === LATER ? 'các tháng sau' : `tháng ${monthLabel(month)}`}"></button></td>`).join('')}</tr>`).join('');
    return `<div class="vat-scroll"><table class="vat-table"><thead><tr class="vat-years"><td></td>${years.map(year => `<th scope="colgroup" class="is-edge" colspan="${months.filter(month => month.startsWith(year)).length}"><span>${year}</span></th>`).join('')}<td class="is-edge"></td></tr>`
      + `<tr><td>Kéo qua ô để tính VAT</td>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }
  function mark(cell) {
    const set = nextAt(cell.dataset.month);
    if (cell.dataset.item === 'rate') cell.textContent = `${set.rate}%`;
    cell.setAttribute('aria-pressed', ticked(set, cell.dataset.item));
  }
  // Mở ở tháng đang xem: cuộn tới và đặt tiêu điểm vào cột đó.
  function reveal(view) {
    const cell = view.querySelector(`.vat-cell[data-month="${form.month}"][data-item="price"]`), scroll = view.querySelector('.vat-scroll');
    if (!cell) return;
    cell.tabIndex = 0;
    scroll.scrollLeft = form.month === today() ? scroll.scrollWidth : cell.offsetLeft - scroll.clientWidth / 2;
    cell.focus({ preventScroll: true });
  }
  function wire(view) {
    const order = cell => [rows().findIndex(item => item.key === cell.dataset.item), columns().indexOf(cell.dataset.month)];
    let drag = null;   // { from: [dòng, cột], on, before: Map }
    const fill = to => {
      // Kéo từ hàng Mức VAT chỉ đổi mức, kéo từ các khoản không đụng mức.
      const line = drag.from[0] === 0 ? 0 : Math.max(1, to[0]);
      const [top, bottom] = [drag.from[0], line].sort((a, b) => a - b), [left, right] = [drag.from[1], to[1]].sort((a, b) => a - b);
      form.next = new Map(drag.before);
      for (const month of columns().slice(left, right + 1)) put(month, rows().slice(top, bottom + 1).reduce((set, item) => withTick(set, item.key, drag.on), nextAt(month)));
      changed(120);
    };
    view.addEventListener('pointerdown', event => {
      const cell = event.target.closest('.vat-cell');
      if (!cell || event.button !== 0 || event.pointerType !== 'mouse' || form.saving) return;
      drag = { from: order(cell), on: cell.getAttribute('aria-pressed') !== 'true', before: new Map(form.next) };
      fill(drag.from);
    });
    view.addEventListener('pointerover', event => {
      const cell = event.target.closest('.vat-cell');
      for (const head of view.querySelectorAll('[data-col]')) head.classList.toggle('is-over', head.dataset.col === cell?.dataset.month);
      if (drag && cell) fill(order(cell));
    });
    window.addEventListener('pointerup', () => { drag = null; }, { signal: form.closed.signal });
    view.addEventListener('click', event => {
      const cell = event.target.closest('.vat-cell'), row = event.target.closest('[data-row]')?.dataset.row, col = event.target.closest('[data-col]')?.dataset.col;
      if (cell && (event.detail === 0 || event.pointerType !== 'mouse')) put(cell.dataset.month, withTick(nextAt(cell.dataset.month), cell.dataset.item, cell.getAttribute('aria-pressed') !== 'true'));
      else if (row) { const on = !columns().every(month => ticked(nextAt(month), row)); for (const month of columns()) put(month, withTick(nextAt(month), row, on)); }
      else if (col) put(col, { ...(taxes(nextAt(col)) ? NONE : presets()[2][2]), rate: nextAt(col).rate });
      else return;
      changed(120);
    });
    view.addEventListener('keydown', event => {
      const cell = event.target.closest('.vat-cell'), step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key];
      if (!cell || !step) return;
      event.preventDefault();
      const at = order(cell), to = view.querySelector(`tbody tr:nth-child(${at[0] + step[0] + 1}) td:nth-of-type(${at[1] + step[1] + 1}) .vat-cell`);
      if (!to) return;
      cell.tabIndex = -1; to.tabIndex = 0; to.focus({ preventScroll: true });
      to.scrollIntoView({ block: 'nearest', inline: 'nearest' });   // focus() tự cuộn thì ô còn nằm một phần dưới cột tên
    });
  }

  // ---- Vẽ ----
  function paint() {
    const { body, answer } = form, view = body.querySelector('.vat-view'), fresh = ready();
    body.querySelector('textarea').value = stateText();
    if (!answer?.items) view.innerHTML = answer?.error ? '' : '<p class="vat-loading">Đang tải…</p>';
    else {
      const first = !view.querySelector('.vat-table');
      if (first) { view.innerHTML = tableHtml(); wire(view); }
      view.querySelectorAll('.vat-cell').forEach(mark);
      if (first) reveal(view);
    }
    const typed = fresh ? answer.typed_rows : 0, ask8 = body.querySelector('.vat-typed');
    ask8.hidden = !typed;
    if (typed) ask8.querySelector('small').textContent = `${typed} chuyến đã có khoản phụ phí đúng bằng VAT của đơn giá. Nếu đó là VAT gõ tay thì khách bị tính hai lần.`;
    if (!form.box) return;
    form.saveButton.disabled = form.saving || !fresh || form.next.size === 0 || (typed > 0 && !ask8.querySelector('input').checked);
    form.box.error(form.saveError || answer?.error || '');
  }
  const wanted = () => [...form.next].sort(([a], [b]) => a.localeCompare(b)).map(([month, { rate, price, other, except }]) => (
    { month: month === LATER ? LATER : `${month}-01`, rate_pct: rate, price, other, except: [...except].sort((a, b) => a - b) }));
  function changed(wait = 0) {
    const turn = ++asked, state = stateText();
    form.saveError = '';
    form.body.querySelector('.vat-typed input').checked = false;
    clearTimeout(timer);
    paint();
    timer = setTimeout(async () => {
      if (!form || turn !== asked) return;
      const answer = await api.readVatPreview(wanted()).catch(problem => ({ error: problem.message }));
      if (!form || turn !== asked) return;
      form.answer = answer.error ? { ...form.answer, error: answer.error } : { ...answer, state };
      paint();
    }, wait);
  }

  function open() {
    if (form) return;
    // Mở đúng tháng đang xem: nút VAT cũng nói về tháng đó.
    const shown = ctx.shownMonthKey(data()), month = pickMonths().includes(shown) ? shown : today();
    const body = document.createElement('div');
    body.className = 'vat-box';
    body.innerHTML = '<textarea name="vat" hidden></textarea><div class="vat-view"></div><label class="entry-ask vat-typed" hidden><input type="checkbox"><b>Vẫn cộng VAT</b><small></small></label>';
    form = { next: new Map(), month, answer: null, saveError: '', saving: false, body, box: null, closed: new AbortController() };
    paint();   // ô ẩn phải có giá trị gốc trước khi mở khung: Xóa nháp trả về đúng giá trị đó
    // Nháp của khung chung đi qua một ô ẩn chứa cả lựa chọn.
    body.querySelector('textarea').addEventListener('input', event => { form.next = new Map(JSON.parse(event.target.value)); if (form.box) changed(); });
    body.querySelector('.vat-typed input').addEventListener('change', paint);
    const box = CongNoModal.open({ kind: 'nhap', title: 'VAT', wide: true, draftKey: `vat:${data().customer_id ?? ''}`, body,
      hasDraft: () => form.next.size > 0,
      actions: [{ label: 'Lưu', primary: true, run: save }],
      onClose: () => {
        form.closed.abort();
        form = null;
        // Sổ vẽ lại sau khi lưu thì nút cũ không còn: tìm nút VAT mới; nút không thấy được thì về nút ⋯.
        [root.querySelector('.vat-settings-open'), root.querySelector('.page-more > summary')].find(element => element?.getClientRects().length > 0)?.focus();
      } });
    Object.assign(form, { box, saveButton: box.el.querySelector('.cn-dialog-foot .is-primary') });
    changed();
  }
  async function save() {
    const { box, body } = form, text = `Đã lưu VAT cho ${sayMonths([...form.next.keys()])}.`;
    const sent = { settings: wanted(), confirm_typed: body.querySelector('.vat-typed input').checked };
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
    changed();   // máy chủ từ chối (dòng vừa đổi): đọc lại số rồi mới cho bấm tiếp
    // Mất mạng giữa chừng: chưa biết đã ghi hay chưa. Nút Thử lại (gửi đúng lệnh cũ, không ghi hai lần) nằm ở đầu sổ, sau hộp này.
    form.saveError = outcome?.status === 'unknown' ? 'Chưa rõ đã lưu chưa. Đóng hộp này rồi bấm Thử lại ở đầu sổ.'
      : result?.message || outcome?.result?.message || 'Chưa lưu được. Thử lại.';
    paint();
  }
  root.addEventListener('click', event => { if (event.target.closest('.vat-settings-open')) open(); });
};
