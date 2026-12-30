// Dòng nguồn tháng PS, chỉ đọc. Không đưa số liệu đối chiếu vào hàng chờ ghi tiền.
(() => {
  'use strict';
  const panel = document.querySelector('#ps-audit');
  if (!panel) return;
  const root = document.querySelector('#ps-report'), health = document.querySelector('#ps-health');
  const { esc, full, fold, monthLabel, dateText } = CongNoFormat;
  const states = { wait: 'Chờ duyệt', done: 'Đã khớp', missing: 'Chưa ghép', check: 'Cần kiểm tra', waived: 'Không tính', split: 'Chờ tách', recovered: 'Tìm được chuyến', candidate: 'Cần xác minh sổ' };
  const columns = { neo: 'Neo', dien: 'Điện', ghep: 'Ghép', khac: 'Khác', combined: 'Health + KĐ' };
  const clock = value => value ? new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : 'chưa có';
  const total = rows => CongNoFormat.sum(rows.flatMap(r => r.parts.filter(p => !p.unverified).map(p => String(p.amount ?? 0))));
  const money = rows => full(String(total(rows)));
  const grouped = r => r.parts.some(p => p.field === 'khac');
  let data, filter = 'all', query = '', seq = 0;
  function status(d) {
    const warnings = [d.error && 'Lần đọc lỗi · ' + d.error, d.stale && 'Nguồn quá 60 phút', d.missing_month && 'Chưa có cấu hình tháng này',
      d.unavailable && (d.reason || 'Chưa có dữ liệu đối soát'), d.outside && d.outside + " dòng ngoài vùng đồng bộ", d.absent && d.absent + ' dòng chưa vào bảng tổng hợp'];
    health.textContent = warnings.filter(Boolean).join(' · ') || 'Nguồn lúc ' + clock(d.created);
    health.classList.toggle('ps-alert', warnings.some(Boolean));
  }
  function bookLink(r, source) {
    const target = r.kind === 'legacy' ? 'g' + r.target : r.target;
    const params = new URLSearchParams({ customer: r.customer, month: r.month, chuyen: target });
    if (source?.recovered || source?.candidates || source?.outside) params.set('psSource', data.month + '/' + source.num);
    return r.customer ? '<a href="/so-khach-v7-live.html?' + esc(params.toString()) + '">' + esc(r.book) + ' ↗</a>' : 'Chưa xác định';
  }
  function feeText(r) {
    if (!r.fees) return '';
    return '<small>' + (r.fees.length ? 'Sổ ghi ' + r.fees.map(f => esc(f.name) + ' ' + full(f.amount)).join(' / ') : 'Chưa có dòng phụ phí') + '</small>';
  }
  function renderRow(r) {
    const book = r.candidates?.length ? r.candidates.map(c => '<div class="ps-option">' + bookLink(c, r) +
      '<small>' + esc([c.date && dateText(c.date), c.booking, ...c.reasons].filter(Boolean).join(' · ')) +
      '</small>' + feeText(c) + '</div>').join('') : bookLink(r, r) + feeText(r);
    const parts = r.parts.map(p => '<div><b>' + esc(p.col + r.num) + '</b> ' + esc(p.name) + (p.field === 'outside' ? ' (ngoài vùng)' : ' → ' + esc(columns[p.field])) +
      ' · ' + (p.amount == null ? 'Không đọc được' : full(String(p.amount))) + '</div>').join('');
    const flags = [r.marks[0] && 'Health', r.marks[1] && 'Kiểm định'].filter(Boolean).join(' · ');
    const note = [...r.issues];
    if (r.primary_state) note.unshift('Phần trong bảng tổng hợp: ' + states[r.primary_state]);
    if (r.month && r.month !== data.month) note.push('Sổ ' + monthLabel(r.month));
    return '<tr><td>' + r.num + '</td><td><b>' + esc(r.container || 'Thiếu cont') + '</b><small>' +
      esc([r.date && dateText(r.date), r.booking].filter(Boolean).join(' · ')) + '</small></td><td>' + book + '<small>' + esc(r.owner) +
      '</small></td><td>' + parts + '<small>' + esc(flags) + '</small></td><td class="ps-money">' + (r.parts.some(p => p.amount == null || p.unverified) ? 'Cần kiểm tra' : money([r])) +
      '</td><td><b class="ps-' + esc(r.state) + '">' + esc(states[r.state]) + '</b><small>' + esc(note.join(' · ')) + '</small></td></tr>';
  }
  function table() {
    const rows = data.rows.filter(r => (filter === 'all' || r.state === filter || (filter === 'outside' && r.outside) || (filter === 'other' && grouped(r)) ||
      (filter === 'flag' && (r.marks.some(Boolean) || r.issues.length))) &&
      fold([r.num, r.container, r.book, r.owner, r.booking, ...(r.candidates ?? []).map(c => c.book), ...r.parts.map(p => p.col + r.num + ' ' + p.name)].join(' ')).includes(fold(query)));
    root.querySelector('tbody').innerHTML = rows.map(renderRow).join('') || '<tr><td colspan="6">Không có dòng phù hợp.</td></tr>';
    root.querySelector('.ps-count').textContent = rows.length + ' dòng · ' + money(rows) + ' đọc được';
    root.querySelectorAll('[data-filter]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.filter === filter)));
  }
  function render() {
    const d = data;
    const controls = '<div class="ps-tools"><b>Tháng nguồn</b>' + (d.months ? '<select aria-label="Tháng nguồn">' +
      d.months.map(m => '<option ' + (m === d.month ? 'selected ' : '') + 'value="' + esc(m) + '">' + esc(monthLabel(m)) + '</option>').join('') + '</select>' : '') +
      '<button class="btn" data-reload>Tải lại</button><span>Thử đọc ' + esc(clock(d.attempt)) + ' · Nguồn thành công ' + esc(clock(d.created)) +
      ' · Tổng hợp ' + esc(clock(d.master)) + '</span></div>';
    if (d.unavailable) { root.innerHTML = controls + '<p class="ps-alert">' + esc(d.reason || 'Chưa có bản nguồn. Không thể kết luận số phí.') + '</p>'; return; }
    const rows = d.rows;
    const cards = ['all', 'wait', 'done', 'missing', 'candidate', 'recovered', 'check', 'waived', 'split'].map(k => {
      const group = rows.filter(r => k === 'all' || r.state === k);
      if (!group.length && k !== 'all') return '';
      return '<button data-filter="' + k + '">' + (states[k] || 'Tổng nguồn') + ' · ' + group.length + '<strong>' + money(group) + '</strong></button>';
    }).join('');
    const alerts = [];
    if (!rows.length) alerts.push('Không thấy dòng phí trong tab. Kiểm tra nguồn trước khi kết luận.');
    if (rows.some(r => r.parts.some(p => p.amount == null))) alerts.push('Tổng chỉ gồm ô tiền hợp lệ.');
    if (d.orphan.length) alerts.push('Có trong bảng tổng hợp nhưng thiếu ở nguồn: ' + d.orphan.join(', '));
    const extra = rows.filter(r => r.outside);
    if (extra.length) alerts.push(extra.length + ' dòng ngoài vùng đồng bộ. Ô chưa xác nhận tên phí được hiển thị riêng và không cộng vào tổng.');
    const lost = rows.filter(r => r.state === 'missing');
    if (lost.length) alerts.push('Chưa ghép dòng ' + lost.map(r => r.num).join(', ') + '. Kiểm tra tại nguồn trước khi tính khách.');
    root.innerHTML = controls + '<div class="ps-cards">' + cards + '</div><p class="ps-alert">' + esc(alerts.join(' ')) + '</p>' +
      '<div class="ps-tools"><b>' + esc(d.tab) + '</b><input type="search" aria-label="Tìm phụ phí" placeholder="Cont, khách, ô nguồn…">' +
      (extra.length ? '<button class="btn" data-filter="outside">Ngoài vùng đồng bộ (' + extra.length + ')</button>' : '') +
      '<button class="btn" data-filter="flag">Cờ và cảnh báo</button><button class="btn" data-filter="other">Gộp vào Khác</button><span class="ps-count"></span></div>' +
      '<div class="ps-scroll"><table><thead><tr><th>Dòng</th><th>Cont · Ngày · Booking</th><th>Sổ · Chủ hàng</th><th>Ô gốc → Loại phí</th><th>Tiền nguồn</th><th>Trạng thái</th></tr></thead><tbody></tbody></table></div>' +
      '<p>Chỉ đối chiếu theo tháng nguồn. Tìm được chuyến chỉ là đối chiếu, chưa ghi thêm phí. Số tiền trên bảng chưa phải số phải thu. Bấm tên sổ để xem chuyến.</p>';
    table();
  }
  async function load(month = '') {
    const id = ++seq, summary = !panel.open;
    if (!summary) root.textContent = 'Đang đối chiếu phụ phí…';
    try {
      const res = await fetch('/api/v7/ps/audit' + (summary ? '?status' : month ? '?month=' + encodeURIComponent(month) : ''), { cache: 'no-store' });
      if (!res.ok) throw new Error('audit');
      const d = await res.json();
      if (seq !== id) return;
      status(d);
      if (!summary) { data = d; query = ''; filter = 'all'; render(); }
    } catch {
      if (id !== seq) return;
      health.textContent = 'Chưa tải được nguồn';
      health.classList.add('ps-alert');
      if (!summary) root.innerHTML = '<button class="btn" data-reload>Thử lại</button>';
    }
  }
  panel.addEventListener('toggle', () => load());
  root.addEventListener('click', event => {
    const b = event.target.closest('button');
    if (b?.dataset.filter) { filter = b.dataset.filter; table(); }
    if (b?.hasAttribute('data-reload')) load(data?.month);
  });
  root.addEventListener('input', e => { if (e.target.matches('input')) { query = e.target.value; table(); } });
  root.addEventListener('change', e => { if (e.target.matches('select')) load(e.target.value); });
  setInterval(() => { if (!document.hidden && !panel.open) load(); }, 300000);
  load();
})();
