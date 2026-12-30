(() => {
  'use strict';
  // Doanh thu cả năm (DOANH-THU-01, specs/doanh-thu-ca-nam.md): một bảng như Excel, hàng × 12 tháng. Chỉ xem. Phần tính ở doanh-thu-model.js.
  const F = CongNoFormat;
  const M = DoanhThuModel;
  const { esc } = F;
  const $ = id => document.getElementById(id);
  const root = $('doanh-thu');

  const query = new URLSearchParams(location.search);
  const state = {
    year: /^20\d\d$/.test(query.get('nam') ?? '') ? query.get('nam') : null,
    by: Object.hasOwn(M.VIEWS, query.get('xep') ?? '') ? query.get('xep') : 'hang',
    metric: query.get('so') === 'cont' ? 'cont' : 'tien',
    open: new Set(), body: null,
  };
  let turn = 0;

  const number = value => F.money(String(value));
  const show = value => number(state.metric === 'cont' ? value : M.millions(value));
  const exact = value => (state.metric === 'cont' ? `${number(value)} cont` : `${number(value)} đ`);
  const put = (node, html) => { if (node.cnHtml !== html) { node.cnHtml = html; node.innerHTML = html; } };
  const timeText = iso => (iso ? `${iso.slice(11, 16)} ngày ${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');   // máy chủ ghi giờ Việt Nam

  function remember() {
    const next = new URLSearchParams();
    if (state.year) next.set('nam', state.year);
    if (state.by !== 'hang') next.set('xep', state.by);
    if (state.metric === 'cont') next.set('so', 'cont');
    history.replaceState(null, '', `${location.pathname}${next.size ? `?${next}` : ''}`);
  }

  function paintHead(body) {
    const at = body.years.indexOf(body.year);
    const step = (label, sign, year) => `<button type="button" class="btn icon-btn" aria-label="${label}"${year ? ` data-year="${esc(year)}"` : ' disabled'}>${sign}</button>`;
    put($('year'), `${step('Năm trước', '‹', at < 0 ? body.years.findLast(year => year < body.year) : body.years[at - 1])}<b>${esc(body.year)}</b>${
      step('Năm sau', '›', at < 0 ? body.years.find(year => year > body.year) : body.years[at + 1])}`);
    $('as-of').textContent = body.checked_at ? `Số liệu ${timeText(body.checked_at)}` : '';
    for (const button of document.querySelectorAll('#metric button')) button.setAttribute('aria-pressed', String(button.dataset.metric === state.metric));
  }

  function notice(body) {
    if (body.state === 'none') return '<p class="note is-critical">Chưa có số liệu. Máy tính mỗi giờ, từ 7 tới 22 giờ.</p>';
    if (body.state === 'stale') return `<p class="note is-warning">Đây là số lúc ${esc(timeText(body.checked_at))}, lượt máy sau đó chưa chạy xong hoặc bị lỗi.</p>`;
    return '';
  }

  function cells(item, view, name, heat = false) {
    return item.cells.map((value, m) => {
      if (value === 0n && !item.unpriced[m]) return '<td class="cn-money is-blank">—</td>';
      const tip = [exact(value), `${name}, tháng ${m + 1}`, ...(item.unpriced[m] ? [`${number(item.unpriced[m])} cont chưa có giá`] : [])].join('\n');
      const level = heat ? M.heat(value, view.max) : 0;
      return `<td class="cn-money${level ? ` h${level}` : ''}${value === 0n ? ' is-blank' : ''}" data-tip="${esc(tip)}">${value === 0n ? '—' : show(value)}</td>`;
    }).join('') + `<td class="cn-money yr" data-tip="${esc(`${exact(item.total)}\n${name}, cả năm`)}">${show(item.total)}</td><td class="cn-money">${esc(M.share(item.total, view.total.total))}</td>`;
  }

  function lineHtml(item, view) {
    const open = item.subs.length > 0 && state.open.has(item.key);
    const name = item.subs.length
      ? `<button type="button" class="fold" data-open="${esc(item.key)}" aria-expanded="${open}"><i class="caret" aria-hidden="true"></i><span>${esc(item.label)}</span></button>`
      : `<span class="flat">${esc(item.label)}</span>`;
    return `<tr${item.loose ? ' class="loose"' : ''}><th scope="row" class="cn-pin nm" title="${esc(item.label)}">${name}</th>${cells(item, view, item.label, !item.loose)}</tr>${
      open ? item.subs.map(sub => `<tr class="sub"><th scope="row" class="cn-pin nm"><span>${esc(sub.label)}</span></th>${cells(sub, view, `${item.label}, ${sub.label.toLowerCase()}`)}</tr>`).join('') : ''}`;
  }

  function tableHtml(body) {
    if (!body.rows.length) return body.state === 'none' ? '' : `<p class="empty">Năm ${esc(body.year)} chưa có số liệu.</p>`;
    const view = M.table(body, state);
    const lack = view.unpriced.map((n, m) => `<td class="cn-money${view.late[m] ? ' hot' : ''}${n ? '' : ' is-blank'}">${n ? number(n) : '—'}</td>`).join('');
    return `<div class="sum"><div class="kv"><span>Doanh thu cả năm</span><b class="big" data-tip="${esc(`${number(view.revenue)} đ\nTiền ghi nợ cho khách, gồm phụ phí và VAT`)}">${M.billions(view.revenue)}</b></div>
        <div class="kv"><span>Số cont</span><b>${number(view.conts)}</b></div>
        <span class="unit">${state.metric === 'cont' ? 'Bảng: số cont' : 'Bảng: triệu đồng, gồm VAT'}</span>
        <div class="seg" role="group" aria-label="Xếp theo">${Object.entries(M.VIEWS).map(([key, label]) => `<button type="button" id="by-${key}" data-by="${key}" aria-pressed="${state.by === key}">${label}</button>`).join('')}</div></div>
      <section class="card"><div class="cn-table-wrap"><table class="cn-table"><colgroup><col class="c-name">${M.MONTHS.map(() => '<col>').join('')}<col class="c-year"><col class="c-share"></colgroup>
      <thead><tr><th scope="col" class="cn-pin">${M.VIEWS[state.by]}</th>${M.MONTHS.map(m => `<th scope="col" class="cn-money${view.late[m] ? ' late' : ''}">T${m + 1}</th>`).join('')}<th scope="col" class="cn-money yr">Cả năm</th><th scope="col" class="cn-money">%</th></tr></thead>
      <tbody>${view.lines.map(item => lineHtml(item, view)).join('')}</tbody>
      <tfoot><tr><th scope="row" class="cn-pin">Tổng</th>${cells(view.total, view, 'Tổng')}</tr>
      <tr class="lack"><th scope="row" class="cn-pin">Cont chưa có giá</th>${lack}<td class="cn-money yr">${number(view.unpricedTotal)}</td><td></td></tr></tfoot></table></div></section>`;
  }

  function paint() {
    if (!state.body) return;
    const active = document.activeElement, id = root.contains(active) ? active.id : '', key = root.contains(active) ? active.dataset.open : null;
    paintHead(state.body);
    put(root, notice(state.body) + tableHtml(state.body));
    const wrap = root.querySelector('.cn-table-wrap');
    if (wrap) CongNoThanhPhan.table(wrap, { label: 'Doanh thu theo tháng' });
    if (key != null) root.querySelector(`[data-open="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
    else if (id) $(id)?.focus({ preventScroll: true });
    document.body.dataset.loaded = '1';
  }

  async function load() {
    const mine = ++turn;
    try {
      const response = await fetch(`/api/v7/revenue${state.year ? `?year=${state.year}` : ''}`, { cache: 'no-store' });
      if (!response.ok) throw Error(String(response.status));
      const body = await response.json();
      if (mine !== turn) return;   // người dùng vừa đổi năm: lượt mới hơn sẽ vẽ
      Object.assign(state, { body, year: body.year });
      $('error').hidden = true;
      paint();
    } catch {
      if (mine !== turn) return;
      const alert = $('error');
      alert.hidden = false;
      alert.innerHTML = `${esc(F.loadError('doanh thu'))}<button type="button" class="btn" id="retry">Thử lại</button>`;
      if (!state.body) root.replaceChildren();
      document.body.dataset.loaded = '1';
    }
  }

  document.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.id === 'retry' || target.id === 'refresh-data') return load();
    if (target.dataset.year) {
      state.year = target.dataset.year;
      state.open.clear();
      remember();
      return load();
    }
    if (target.dataset.metric) state.metric = target.dataset.metric;
    else if (target.dataset.by) { state.by = target.dataset.by; state.open.clear(); }
    else if (target.dataset.open != null) { if (!state.open.delete(target.dataset.open)) state.open.add(target.dataset.open); }
    else return;
    remember();
    paint();
  });
  globalThis.DataTip.mount('#doanh-thu');
  load();
})();
