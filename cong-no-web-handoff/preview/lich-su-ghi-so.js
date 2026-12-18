/* Lịch sử ghi sổ (LICH-SU-GHI-SO-01): chọn ngày, lọc người làm, đọc GET /api/v7/activity. Vẽ ở lich-su-ghi-so-view.js.
 * Hôm nay đọc lại mỗi 60 giây và khi quay lại tab; ngày cũ đọc một lần (Lịch sử chỉ thêm, không sửa). Ngày đang xem nằm trên
 * địa chỉ (?ngay=yyyy-mm-dd) để tải lại hay gửi link vẫn đúng ngày. Chỉ đọc, không có nút ghi. */
(() => {
  'use strict';
  const V = globalThis.LichSuGhiSoView;
  const root = document.getElementById('lich-su');
  const asOf = document.getElementById('as-of');
  const DAY = /^\d{4}-\d\d-\d\d$/;
  const vnToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
  const asked = new URLSearchParams(location.search).get('ngay') ?? '';
  // day null là hôm nay; data: ngày → thân API (null là đọc lỗi); loading: ngày đang đọc.
  // names: login → tên ngắn gặp ở các ngày đã đọc, để nút lọc một người vẫn đúng tên khi đổi sang ngày người đó không ghi gì.
  const state = { day: DAY.test(asked) && asked < vnToday() ? asked : null, filter: 'all', query: '', opened: new Set(), data: new Map(), loading: null, names: new Map() };
  const day = () => state.day ?? vnToday();

  // Vẽ lại thay cả khối: giữ tiêu điểm ở đúng nút/ô người vừa dùng để bàn phím không bị đẩy về đầu trang.
  const FOCUS = ['data-act-filter', 'data-act-date', 'data-act-day', 'data-act-retry', 'data-act-more'];
  function paint() {
    const active = root.contains(document.activeElement) ? document.activeElement : null;
    const attr = active && FOCUS.find(key => active.hasAttribute(key));
    const value = attr && active.getAttribute(attr);
    root.innerHTML = V.html({ day: day(), today: vnToday(), filter: state.filter, query: state.query, opened: state.opened, body: state.data.get(day()), names: state.names });
    for (const wrap of root.querySelectorAll('.cn-table-wrap')) CongNoThanhPhan.table(wrap, { label: 'Việc đã ghi trong ngày' });
    if (attr) (root.querySelector(`[${attr}="${CSS.escape(value)}"]`) ?? root.querySelector(`[${attr}]:not(:disabled)`))?.focus();
  }

  async function load(force = false) {
    const wanted = day();
    if (state.loading === wanted || (!force && state.data.get(wanted) && wanted !== vnToday())) return;
    state.loading = wanted;
    let changed = true;
    try {
      const body = await CongNoNet.fetchJson(wanted === vnToday() ? '/api/v7/activity' : `/api/v7/activity?day=${encodeURIComponent(wanted)}`, { what: 'lịch sử ghi sổ' });
      changed = JSON.stringify(state.data.get(wanted)) !== JSON.stringify(body);   // tự đọc lại mà không có gì mới thì không đụng màn
      state.data.set(wanted, body);
      for (const event of body.events ?? []) if (event.actor_name) state.names.set(event.actor, event.actor_name);
      if (asOf) asOf.textContent = `Cập nhật ${new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' })}`;
    } catch {
      if (state.data.get(wanted)) changed = false;   // đang có bản đọc được thì giữ, lần sau đọc lại
      else state.data.set(wanted, null);
    }
    if (state.loading === wanted) state.loading = null;
    if (changed && day() === wanted) paint();
  }

  function show(value) {
    state.day = !value || value === 'today' || value >= vnToday() ? null : value;
    if (state.data.get(day()) === null) state.data.delete(day());
    state.opened.clear();
    const url = new URL(location.href);
    if (state.day) url.searchParams.set('ngay', state.day); else url.searchParams.delete('ngay');
    history.replaceState(null, '', url);
    paint();
    load();
  }

  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-act-day')) show(button.dataset.actDay);
    else if (button.hasAttribute('data-act-filter')) { state.filter = button.dataset.actFilter; paint(); }
    else if (button.hasAttribute('data-act-more')) {
      const id = button.dataset.actMore;
      if (!state.opened.delete(id)) state.opened.add(id);
      paint();
    } else if (button.hasAttribute('data-act-retry')) { state.data.delete(day()); paint(); load(true); }
  });
  root.addEventListener('change', event => {
    const input = event.target.closest('[data-act-date]');
    if (input && DAY.test(input.value)) show(input.value);
  });
  document.getElementById('find')?.addEventListener('input', event => { state.query = event.target.value; paint(); });
  document.getElementById('refresh-data')?.addEventListener('click', () => load(true));
  const again = () => { if (!document.hidden && day() === vnToday()) load(); };
  setInterval(again, 60_000);
  document.addEventListener('visibilitychange', again);
  paint();
  load();
})();
