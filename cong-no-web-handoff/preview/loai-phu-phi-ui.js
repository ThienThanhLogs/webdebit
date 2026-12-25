(() => {
  'use strict';
  // COT-PHU-PHI-02 (specs/v7-cot-phu-phi-chung.md): Quản trị › Loại phụ phí, chỉ quản lý. Đọc GET /api/v7/admin/fee-types (danh
  // mục kèm số chuyến, số sổ và 50 lần đổi gần nhất). Ba nhóm: có cột trên sổ (theo thứ tự cột chung), cộng vào cột Khác, đã ngừng
  // dùng. Sửa tên, tính chất; ngừng dùng (hỏi lại), dùng lại; thêm loại. Đổi cột (dời, ẩn, thêm) ở tên cột trên Sổ khách, không ở
  // đây; COT-PHU-PHI-03: loại có cột riêng ở vài sổ ghi số sổ (own_books). Loại hệ thống (Khác, Giảm trừ, Phụ phí ban đầu) chỉ
  // xem. Không đụng tiền: khoản đã ghi giữ nguyên loại và số.
  const { esc } = CongNoFormat;
  const $ = id => document.getElementById(id);
  const URL_DATA = '/api/v7/admin/fee-types';
  const KIND = { service: 'Phí dịch vụ', pass_through: 'Chi hộ' };
  const UNKNOWN = 'Mất kết nối hoặc máy chủ lỗi, chưa rõ đã lưu chưa. Đã đọc lại: xem lại rồi mới bấm; bấm lại thì không ghi hai lần.';
  // pending: một việc đang hỏi hay đang gõ một lúc ({ kind: 'edit' | 'off', id } | { kind: 'add' }). keys: khóa chống ghi trùng theo ý
  // định, giữ tới khi biết chắc kết quả (mất mạng thì bấm lại cùng khóa, máy chủ trả kết quả cũ).
  let data = null, pending = null, busy = false, toastTimer = 0, formError = '';
  const keys = new Map();
  const newKey = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

  const types = () => data?.fee_types ?? [];
  const typeName = id => types().find(type => type.id === id)?.name ?? `Loại #${id}`;
  const columns = () => types().filter(type => type.default_position != null).sort((a, b) => a.default_position - b.default_position);
  const usage = type => (type.trips ? `${type.trips} chuyến · ${type.books} sổ có khoản` : 'Chưa có khoản nào')
    + (type.own_books ? ` · cột riêng ở ${type.own_books} sổ` : '');
  const at = iso => new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  function flash(text) {
    const box = $('flash');
    clearTimeout(toastTimer);
    box.textContent = text;
    box.hidden = !text;
    if (text) toastTimer = setTimeout(() => { box.hidden = true; }, 5000);
  }
  function fail(text, retry = false) {
    const box = $('error');
    box.innerHTML = text ? `<span>${esc(text)}</span>${retry ? '<button type="button" class="nd-btn" id="retry">Thử lại</button>' : ''}` : '';
    box.hidden = !text;
    if (retry) $('retry').addEventListener('click', load);
  }

  // ---- Vẽ ----
  const tag = type => type.kind === 'pass_through' ? '<span class="lpp-tag">Chi hộ</span>' : '';
  const head = (type, sub) => `<div class="lpp-what"><div class="name">${esc(type.name)}${tag(type)}</div><div class="sub">${esc(sub)}</div></div>`;
  const error = () => formError ? `<p class="nd-field-error lpp-error" role="alert">${esc(formError)}</p>` : '';
  // Ô chọn tính chất; vẽ lại (đang gửi, máy chủ báo trùng tên) giữ chữ đang gõ và tính chất đang chọn (pending.name, pending.value).
  const kindSelect = (selected, label) => `<select class="nd-box lpp-kind" aria-label="${label}">${Object.entries(KIND).map(([value, text]) =>
    `<option value="${value}"${value === selected ? ' selected' : ''}>${text}</option>`).join('')}</select>`;
  function editHtml(type) {
    return `<div class="lpp-row lpp-ask" data-id="${type.id}" role="group" aria-label="Sửa loại ${esc(type.name)}">`
      + `<div class="nd-rename"><input class="lpp-name-input" type="text" maxlength="200" value="${esc(pending.name ?? type.name)}" aria-label="Tên loại">`
      + `${kindSelect(pending.value ?? type.kind, 'Tính chất')}</div>`
      + '<div class="nd-acts"><button type="button" class="nd-btn lpp-off" data-act="off">Ngừng dùng…</button>'
      + '<button type="button" class="nd-btn" data-act="cancel">Thôi</button>'
      + '<button type="button" class="nd-btn primary" data-act="save">Lưu ở mọi sổ</button></div>'
      + `<p class="lpp-ask-note">Tên và tính chất đổi ở mọi sổ, cả khoản đã ghi; số tiền không đổi.</p>${error()}</div>`;
  }
  function offHtml(type) {
    const column = type.default_position != null ? ` Cột ${type.name} bỏ khỏi mọi sổ, tiền của loại này cộng vào cột Khác.`
      : type.own_books ? ` Cột riêng ở ${type.own_books} sổ cũng bỏ, tiền cộng vào cột Khác.` : '';
    return `<div class="lpp-row lpp-ask danger" data-id="${type.id}" role="group" aria-label="Xác nhận ngừng dùng">`
      + `<span class="ask">Ngừng dùng <b>${esc(type.name)}</b>? Khoản mới ở mọi sổ không chọn được loại này.${esc(column)} Khoản đã ghi giữ nguyên.</span>`
      + '<div class="nd-acts"><button type="button" class="nd-btn" data-act="cancel">Thôi</button>'
      + '<button type="button" class="nd-btn danger" data-act="off-confirm">Ngừng dùng</button></div>' + `${error()}</div>`;
  }
  function rowHtml(type, number = '') {
    if (pending?.id === type.id) return pending.kind === 'edit' ? editHtml(type) : offHtml(type);
    const lead = number ? `<span class="lpp-pos" aria-label="Cột thứ ${number}">${number}</span>` : '';
    if (type.system_key) return `<div class="lpp-row system" data-id="${type.id}">${lead}${head(type, `Loại hệ thống, không sửa · ${usage(type)}`)}</div>`;
    // Mỗi dòng một nút: Sửa (trong dòng sửa mới có Ngừng dùng) hay Dùng lại.
    const acts = type.active
      ? `<button type="button" class="nd-btn" data-act="edit" aria-label="Sửa ${esc(type.name)}">Sửa</button>`
      : `<button type="button" class="nd-btn" data-act="on" aria-label="Dùng lại ${esc(type.name)}">Dùng lại</button>`;
    return `<div class="lpp-row" data-id="${type.id}">${lead}${head(type, usage(type))}<div class="nd-acts">${acts}</div></div>`;
  }
  function addHtml() {
    if (pending?.kind !== 'add') return '';
    return '<div class="lpp-row lpp-ask lpp-add" role="group" aria-label="Thêm loại phụ phí">'
      + `<div class="nd-rename"><input class="lpp-name-input" type="text" maxlength="200" placeholder="Tên loại, ví dụ Nâng hạ" aria-label="Tên loại mới" value="${esc(pending.name ?? '')}">`
      + `${kindSelect(pending.value ?? 'service', 'Tính chất loại mới')}</div>`
      + '<div class="nd-acts"><button type="button" class="nd-btn" data-act="cancel">Thôi</button><button type="button" class="nd-btn primary" data-act="add-confirm">Thêm</button></div>'
      + `<p class="lpp-ask-note">Loại mới cộng vào cột Khác; muốn có cột thì bấm dấu + cạnh chữ Khác trên Sổ khách.</p>${error()}</div>`;
  }
  // Một dòng Lịch sử: đổi danh mục (trước → sau của dòng loại) hay đổi bộ cột (bộ trước → bộ sau).
  function eventText(event) {
    const before = event.before ?? {}, after = event.after ?? {}, command = event.payload?.command;
    if (command === 'set_fee_columns') {
      const old = before.fee_columns ?? [], now = after.fee_columns ?? [];
      const added = now.filter(id => !old.includes(id)), removed = old.filter(id => !now.includes(id));
      const parts = [...added.map(id => `thêm cột ${typeName(id)}`), ...removed.map(id => `ẩn cột ${typeName(id)}`)];
      const list = now.length ? now.map(typeName).join(', ') : 'chỉ cột Khác';
      return `${parts.length ? parts.join(', ').replace(/^./, c => c.toUpperCase()) : 'Đổi thứ tự cột'}: ${list}`;
    }
    if (command === 'add_fee_type') return `Thêm loại ${after.name} (${KIND[after.kind] ?? after.kind})`;
    if (command === 'rename_fee_type') return `Đổi tên ${before.name} → ${after.name}`;
    if (command === 'set_fee_type_kind') return `${after.name}: ${KIND[before.kind] ?? before.kind} → ${KIND[after.kind] ?? after.kind}`;
    if (command === 'set_fee_type_active') return `${after.active ? 'Dùng lại' : 'Ngừng dùng'} ${after.name}${!after.active && before.default_position != null ? ', bỏ cột' : ''}`;
    return 'Đổi danh mục phụ phí';
  }
  function draw() {
    const cols = columns(), shown = new Set(cols.map(type => type.id));
    const other = types().filter(type => type.active && !shown.has(type.id)).sort((a, b) => Boolean(a.system_key) - Boolean(b.system_key) || a.sort - b.sort);
    const off = types().filter(type => !type.active);
    $('cols-count').textContent = `${cols.length} cột`;
    $('other-count').textContent = `${other.length} loại`;
    $('off-count').textContent = `${off.length} loại`;
    $('cols').innerHTML = cols.length ? cols.map((type, index) => rowHtml(type, index + 1)).join('') : '<p class="nd-empty">Chưa có cột nào: mọi phụ phí vào cột Khác.</p>';
    $('other').innerHTML = addHtml() + other.map(type => rowHtml(type)).join('');
    $('off-card').hidden = !off.length;
    $('off').innerHTML = off.map(type => rowHtml(type)).join('');
    const events = data?.events ?? [];
    $('history').innerHTML = events.length ? events.map(event => `<div class="nd-hist"><span class="what">${esc(eventText(event))}</span>`
      + `<span class="at">${esc(event.actor_name ?? event.actor ?? '')} · ${esc(at(event.at))}</span></div>`).join('') : '<p class="nd-empty">Chưa có lần đổi nào.</p>';
    $('add-open').disabled = busy || pending?.kind === 'add';
    $('refresh-data').disabled = busy;
    // Đang gửi: khóa mọi nút của các dòng vừa vẽ (vẽ lại sau khi xong thì mở lại).
    if (busy) document.querySelectorAll('.lpp-row button, .lpp-row input, .lpp-row select').forEach(control => { control.disabled = true; });
    // Dòng sửa, thêm: vào ô tên. Hỏi ngừng dùng: đứng ở Thôi, Enter lỡ tay không ngừng dùng.
    else document.querySelector('.lpp-ask .lpp-name-input, .lpp-ask.danger [data-act="cancel"]')?.focus();
  }

  async function load() {
    try {
      const body = await CongNoNet.fetchJson(URL_DATA, { what: 'danh mục phụ phí' });
      if (!body || !Array.isArray(body.fee_types) || !Array.isArray(body.events)) throw Error('Không đọc được danh mục phụ phí.');
      data = body;
      fail('');
      draw();
    } catch (problem) {
      fail(CongNoNet.messageOf(problem, 'Không đọc được danh mục phụ phí.'), true);
      if (!data) $('cols').innerHTML = '';
    }
  }

  // Gửi một lệnh danh mục; đọc lại và vẽ xong rồi mới báo. Máy chủ từ chối rõ (4xx) thì bỏ khóa và báo ngay ở dòng đang sửa; mất
  // mạng, lỗi máy chủ hay khóa đã dùng cho nội dung khác thì chưa rõ: giữ khóa, đọc lại rồi báo.
  async function post(url, body, done) {
    const intent = JSON.stringify([url, body]);
    const key = keys.get(intent) ?? newKey();
    keys.set(intent, key);
    busy = true;
    formError = '';
    draw();
    try {
      let response;
      try { response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idempotency_key: key, ...body }) }); }
      catch { await load(); fail(UNKNOWN); return false; }
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        const unknown = response.status >= 500 || result?.error === 'IDEMPOTENCY_CONFLICT';
        if (unknown) { await load(); fail(UNKNOWN); return false; }
        keys.delete(intent);
        formError = result?.message || 'Chưa lưu được. Thử lại sau.';
        return false;
      }
      keys.delete(intent);
      pending = null;
      await load();
      flash(done);
      return true;
    } finally {
      busy = false;
      draw();
    }
  }

  const update = (id, fields, done) => post('/api/v7/fee-types/update', { fee_type_id: id, ...fields }, done);
  const typed = row => row.querySelector('.lpp-name-input').value.normalize('NFC').trim().replace(/\s+/g, ' ');
  // Tên và tính chất là hai lệnh: đổi tên trước, được rồi mới đổi tính chất (dòng sửa mở lại cho lệnh thứ hai).
  async function save(row, type) {
    const name = typed(row), kind = row.querySelector('.lpp-kind').value;
    Object.assign(pending, { name, value: kind });
    if (!name) { formError = 'Gõ tên loại.'; draw(); return; }
    if (name === type.name && kind === type.kind) { pending = null; draw(); return; }
    if (name !== type.name && !await update(type.id, { command: 'rename_fee_type', name }, `Đã đổi tên ${type.name} thành ${name} ở mọi sổ.`)) return;
    if (kind !== type.kind) {
      pending = { kind: 'edit', id: type.id, name, value: kind };
      await update(type.id, { command: 'set_fee_type_kind', kind }, `Đã đổi ${name} thành ${KIND[kind]} ở mọi sổ.`);
    }
  }

  document.querySelector('.lpp-main').addEventListener('click', event => {
    const button = event.target.closest('button[data-act]');
    if (!button || busy) return;
    const row = button.closest('.lpp-row'), type = types().find(item => item.id === Number(row?.dataset.id));
    const act = button.dataset.act;
    formError = '';
    if (act === 'edit' || act === 'off') { pending = { kind: act, id: type.id }; draw(); }
    else if (act === 'cancel') { pending = null; draw(); }
    else if (act === 'save') save(row, type);
    else if (act === 'off-confirm') update(type.id, { command: 'set_fee_type_active', active: false }, `Đã ngừng dùng ${type.name} ở mọi sổ.`);
    else if (act === 'on') update(type.id, { command: 'set_fee_type_active', active: true }, `Đã dùng lại ${type.name}. Muốn có cột thì bấm dấu + cạnh chữ Khác trên Sổ khách.`);
    else if (act === 'add-confirm') {
      const name = typed(row), kind = row.querySelector('.lpp-kind').value;
      Object.assign(pending, { name, value: kind });
      if (!name) { formError = 'Gõ tên loại mới.'; draw(); return; }
      post('/api/v7/fee-types', { name, kind }, `Đã thêm loại ${name}.`);
    }
  });
  document.querySelector('.lpp-main').addEventListener('keydown', event => {
    if (busy) return;
    if (event.key === 'Escape' && pending) { pending = null; formError = ''; draw(); }
    else if (event.key === 'Enter' && event.target.matches('.lpp-name-input')) event.target.closest('.lpp-row').querySelector('.primary')?.click();
  });
  $('add-open').addEventListener('click', () => { if (!busy) { pending = { kind: 'add' }; formError = ''; draw(); } });
  $('refresh-data').addEventListener('click', () => { flash(''); load(); });
  load();
})();
