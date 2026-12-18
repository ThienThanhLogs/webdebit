/* Trang Máy chạy (MAY-CHAY-01): chỉ xem. Đọc /api/v7/machine/now: dòng trạng thái, việc máy đã ghi vào sổ hôm nay, bảng việc của
 * Hermes, lịch các job, máy Zalo, mọi job. Văn phòng vẽ lượt đối soát với Sheet sổ nợ, xem lại lượt và diễn tập gỡ 10/12/2026 cùng
 * máy đối soát. Mất kết nối thì báo và đứng yên. */
(() => {
  'use strict';
  const M = MayChayModel, F = CongNoFormat, $ = id => document.getElementById(id);
  const esc = F.esc;
  const POLL_LIVE = 2000, POLL_HIDDEN = 30000, FETCH_TIMEOUT = 8000, FEED_KEPT = 60, FEED_SHOWN = 40;
  // Nhãn trạng thái dùng thành phần chung cn-tag (CHUAN-GIAO-DIEN-01); tông của model (ok, new, warn, bad, info) đổi sang tông của thành phần.
  const TAG = { ok: 'is-info', new: 'is-credit', warn: 'is-warning', bad: 'is-critical', info: '' };
  const JOB_STATE = { ok: 'Bình thường', running: 'Đang chạy', late: 'Trễ lịch', failed: 'Lần trước lỗi', off: 'Đang tắt', unknown: '—' };

  const state = { data: null, labels: new Map(), offline: false, tasksKey: null, jobsKey: null, moneyHtml: null, feedHtml: null, feed: new Map() };
  const labelOf = id => state.labels.get(String(id));
  function setText(id, value) { const node = $(id); if (node.textContent !== value) node.textContent = value; }

  function paintStatus() {
    const jobs = state.data?.jobs ?? [];
    setText('now', state.offline ? 'Mất kết nối máy chủ. Số dưới đây có thể cũ.' : state.data ? M.idleLine({ now: state.data.now, jobs }) : 'Đang tải…');
    const busy = jobs.some(job => job.state === 'running'), bad = jobs.some(job => ['failed', 'late', 'off'].includes(job.state));
    $('lamp').className = `lamp ${state.offline || bad ? 'bad' : busy ? 'run' : state.data ? 'ok' : ''}`;
  }

  // Việc máy đã ghi vào sổ hôm nay qua hộp chờ (gom theo sổ), rồi nhật ký các job theo giờ systemd báo.
  function paintMoney() {
    const items = M.todayMoney(state.data?.auto);
    const today = items.map(item => `<div class="card"><span class="cn-tag ${TAG[item.tone] ?? ''}">${esc(item.tag)}</span><b><a href="/so-khach-v7-live.html?customer=${encodeURIComponent(item.id)}">${esc(labelOf(item.id) ?? `Sổ ${item.id}`)}</a></b>${item.amt ? `<div class="amt">${esc(item.amt)}</div>` : ''}<div class="why">${esc(M.hhmm(item.at))} · ${esc(item.why ?? '')}</div></div>`);
    const html = [`<div class="today-head">${today.length ? `Hôm nay máy đã ghi ${today.length} việc` : 'Hôm nay máy chưa ghi gì vào sổ'}</div>`, ...today].join('');
    if (html !== state.moneyHtml) { $('cards').innerHTML = html; state.moneyHtml = html; }
    const lines = [...state.feed.values()].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, FEED_SHOWN);
    const feed = lines.map(item => `<li${item.bad ? ' class="bad"' : ''}><time>${esc(String(item.at).slice(11, 19))}</time><span>${esc(item.text)}</span></li>`).join('');
    if (feed !== state.feedHtml) { $('log').innerHTML = feed; state.feedHtml = feed; }
  }

  function paintTasks() {
    const office = state.data?.office ?? { state: 'off', tasks: {} };
    const items = Object.entries(office.tasks ?? {});
    const badge = $('task-n');
    badge.textContent = items.length || '';
    badge.className = items.some(([, task]) => task.level === 'urgent') ? 'cn-count is-alert' : 'cn-count';
    const key = JSON.stringify([office.state, office.updated_at, items, state.labels.size]);
    if (key === state.tasksKey) return;
    state.tasksKey = key;
    const named = text => esc(M.withNames(text, labelOf));
    const cls = { urgent: 'is-critical', warn: 'is-warning', info: 'is-credit' }, tag = { urgent: 'Gấp', warn: 'Cần xem', info: 'Ghi chú' };
    const rows = items.map(([id, task]) => {
      const customer = M.taskCustomer(id);
      const title = customer ? `<a href="/so-khach-v7-live.html?customer=${encodeURIComponent(customer)}">${named(task.title)}</a>` : named(task.title);
      return `<div class="card"><span class="cn-tag ${cls[task.level] ?? 'is-credit'}">${tag[task.level] ?? 'Ghi chú'}</span><b>${title}</b><div class="why">${named(task.body)}</div></div>`;
    });
    const updated = office.updated_at ? `Hermes cập nhật lúc ${M.hhmm(office.updated_at)} ngày ${Number(office.updated_at.slice(8, 10))}/${Number(office.updated_at.slice(5, 7))}. Thẻ do AI viết, cần chủ sổ xem lại.` : 'Hermes chưa chạy lần nào.';
    $('tasks').innerHTML = `<div class="mock">${esc(updated)}</div>${rows.join('') || '<div class="none">Chưa có việc cần giao. Lượt không có gì mới thì quản lý không gọi AI.</div>'}`;
  }

  function paintJobs() {
    const jobs = state.data?.jobs ?? [], key = JSON.stringify(jobs);
    if (key === state.jobsKey) return;
    state.jobsKey = key;
    $('jobs-body').innerHTML = jobs.map(job => `<tr class="job-${esc(job.state)}"><td class="cn-pin">${esc(job.name)}</td><td>${esc(job.does)}</td><td>${esc(job.every)}</td><td>${job.last ? esc(`${M.hhmm(job.last)} ${Number(job.last.slice(8, 10))}/${Number(job.last.slice(5, 7))}`) : '—'}</td><td>${job.next ? esc(`${M.hhmm(job.next)} ${Number(job.next.slice(8, 10))}/${Number(job.next.slice(5, 7))}`) : '—'}</td><td class="is-key">${esc(JOB_STATE[job.state] ?? job.state)}</td></tr>`).join('');
    CongNoThanhPhan.table($('jobs-wrap'), { label: 'Các job trên máy chủ' });
  }

  // Nhóm "Máy Zalo" (ZALO-AGENT-01): mỗi bộ xử lý một dòng câu thường; chưa có file báo về thì một dòng "Chưa có máy Zalo báo về".
  function paintZalo() {
    const view = M.zaloLines(state.data?.zalo), key = JSON.stringify(view);
    if (key === state.zaloKey) return;
    state.zaloKey = key;
    const head = $('zalo-head');
    head.textContent = view.head;
    head.className = `zalo-sub zalo-${view.tone}`;
    $('zalo-rows').innerHTML = view.rows.map(row => `<li class="zr zr-${esc(row.tone)}" data-zalo="${esc(row.id)}"><b>${esc(row.name)}</b><span>${esc(row.text)}</span></li>`).join('');
  }

  // Nhóm "Bot Zalo hỏi đáp" (ZALO-BOT-01): chưa cài bot thì ẩn hẳn; cùng kiểu dòng với nhóm "Máy Zalo".
  function paintBot() {
    const view = M.botLines(state.data?.zalo_bot), key = JSON.stringify(view);
    if (key === state.botKey) return;
    state.botKey = key;
    $('bot').hidden = !view;
    if (!view) return;
    const head = $('bot-head');
    head.textContent = view.head;
    head.className = `zalo-sub zalo-${view.tone}`;
    $('bot-rows').innerHTML = view.rows.map(row => `<li class="zr zr-${esc(row.tone)}" data-bot="${esc(row.id)}"><b>${esc(row.name)}</b><span>${esc(row.text)}</span></li>`).join('');
  }

  // Khối "Mọi job" (JOB-01 phần 2): mỗi máy một nhóm; dòng cần xem luôn hiện, dòng ổn gập trong "Xem N job ổn". Không có dữ liệu thì ẩn.
  function paintAllJobs() {
    const view = M.allJobsLines(state.data?.all_jobs), key = JSON.stringify(view);
    if (key === state.allJobsKey) return;
    state.allJobsKey = key;
    $('alljobs').hidden = !view;
    if (!view) return;
    const head = $('alljobs-head');
    head.textContent = view.head;
    head.className = `zalo-sub zalo-${view.tone}`;
    const line = row => `<li class="zr zr-${esc(row.tone)}" data-job="${esc(row.id)}"><b>${esc(row.name)}</b><span>${esc(row.text)}</span></li>`;
    const open = new Set([...document.querySelectorAll('#alljobs-machines details[open]')].map(node => node.dataset.machine));
    $('alljobs-machines').innerHTML = view.machines.map(item => `<div class="aj-machine" data-machine="${esc(item.machine)}">`
      + `<h3>${esc(item.name)}${item.head ? ` <span class="zalo-sub zalo-${esc(item.headTone)}">${esc(item.head)}</span>` : ''}</h3>`
      + (item.problems.length ? `<ul class="zalo-rows">${item.problems.map(line).join('')}</ul>` : '')
      + (item.fine.length ? `<details data-machine="${esc(item.machine)}"${open.has(item.machine) ? ' open' : ''}><summary>${item.problems.length ? 'Xem' : 'Xem cả'} ${item.fine.length} job ổn hoặc không cần canh</summary><ul class="zalo-rows">${item.fine.map(line).join('')}</ul></details>` : '')
      + '</div>').join('');
  }

  // ----- Đọc API -----
  async function loadCustomers() {
    try {
      const body = await CongNoNet.customers();
      globalThis.AppNav?.setCustomers(body.customers ?? []);
      state.labels = F.customerLabels(body.customers ?? []);
      state.tasksKey = null; state.moneyHtml = null;
    } catch { /* không có tên thì hiện "Sổ <id>" */ }
  }
  function rememberJobRuns() {
    for (const job of state.data.jobs ?? []) {
      const event = M.jobEvent(job);
      if (event) state.feed.set(event.key, event);
    }
    while (state.feed.size > FEED_KEPT) state.feed.delete([...state.feed.values()].sort((a, b) => (a.at < b.at ? -1 : 1))[0].key);
  }
  function paint() {
    paintStatus(); paintMoney(); paintTasks(); paintJobs(); paintZalo(); paintBot(); paintAllJobs();
  }
  let timer = null;
  async function poll() {
    clearTimeout(timer);
    if (document.hidden) { timer = setTimeout(poll, POLL_HIDDEN); return; }
    try {
      const response = await fetch('/api/v7/machine/now', { cache: 'no-store', signal: AbortSignal.timeout(FETCH_TIMEOUT) });
      if (!response.ok) throw new Error(String(response.status));
      state.data = await response.json();
      state.offline = false;
      rememberJobRuns();
    } catch {
      state.offline = true;
    }
    // Vẽ lỗi cũng phải hẹn lượt sau: không hẹn thì trang thôi hỏi máy chủ tới khi tải lại.
    try { paint(); } finally { timer = setTimeout(poll, POLL_LIVE); }
  }

  const showTab = which => { $('tab-money').setAttribute('aria-pressed', String(which === 'money')); $('tab-tasks').setAttribute('aria-pressed', String(which === 'tasks')); $('money-box').hidden = which !== 'money'; $('tasks-box').hidden = which !== 'tasks'; };
  $('tab-money').addEventListener('click', () => showTab('money'));
  $('tab-tasks').addEventListener('click', () => showTab('tasks'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  $('refresh-data').addEventListener('click', () => poll());

  loadCustomers().then(() => { if (state.data) paint(); });
  poll();
})();
