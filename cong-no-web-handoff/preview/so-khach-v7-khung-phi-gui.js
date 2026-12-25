/* Khung Chi tiết phụ phí: lệnh đang gửi và chữ đang gõ (KHUNG-PHU-PHI-01, SUA-LOI-01). Enter là lệnh rời ô nhập ngay và thành một
 * việc trong `jobs`, khung vẽ nó thành dòng "đang lưu". Vì vậy chữ trong ô nhập luôn là thứ chưa gửi, và câu trả lời của máy chủ chỉ đổi
 * các dòng, không đụng ô đang gõ. so-khach-v7-fee-ui.js dựng khung và dựng lệnh; nạp trước file đó.
 * `hooks`: attempt(job) gửi một việc; settled(job, reply) khi biết kết quả; unsure(job) khi mất kết nối. */
window.SoKhachV7FeeBox = (boxEl, ctx, hooks) => {
  'use strict';
  const { api, escape } = ctx;
  const TYPING = '.fee-add-type,.fee-add-name,.fee-add-amount,.fee-add-note,.fee-line-amount,.fee-line-note';
  // Một ô của khung nhận ra bằng lớp đầu và id khoản (dòng thêm khoản không có id).
  const keyAt = (cls, line) => `.${cls}${line === undefined ? '' : `[data-line="${line}"]`}`;
  const partsOf = node => ({ cls: node.className.split(' ')[0], line: node.dataset.line });

  // Thay một khoản là hủy khoản cũ và ghi khoản mới (id mới, máy chủ trả khoản theo id), nên khung tự giữ thứ tự: khoản mới đứng
  // đúng chỗ khoản cũ, bấm lại chỗ đó vẫn là khoản đó.
  const orders = new Map();     // đích → id khoản theo thứ tự đang hiện
  const expected = new Map();   // id khoản đang được thay → khoản mới mà lệnh vừa gửi sẽ tạo ra
  const renamed = new Map();    // id cũ → id mới
  const now = id => { let at = Number(id); while (renamed.has(at)) at = renamed.get(at); return at; };
  const matches = (line, want) => Number(line.fee_type_id) === want.fee_type_id && String(line.amount_vnd) === want.amount_vnd
    && (line.note ?? '').trim() === want.note;
  // Khoản không còn vẫn giữ chỗ: lệnh xóa bị từ chối thì khoản quay lại đúng chỗ cũ.
  function order(target, lines) {
    const before = orders.get(target) ?? [];
    const fresh = lines.filter(line => !before.includes(line.id));
    const shown = [], slots = [];
    for (const id of before) {
      let line = lines.find(item => item.id === id);
      const want = !line && expected.get(id);
      const at = want ? fresh.findIndex(item => item.id != null && matches(item, want)) : -1;
      if (at >= 0) { [line] = fresh.splice(at, 1); renamed.set(id, line.id); expected.delete(id); }
      if (line) shown.push(line);
      slots.push(line ? line.id : id);
    }
    orders.set(target, [...slots, ...fresh.map(line => line.id).filter(id => id != null)]);
    return [...shown, ...fresh];
  }

  // Ô một dòng tự bỏ dấu xuống dòng của ghi chú cũ, nên bỏ ở bản gốc khi so.
  const initial = node => node.defaultValue.replace(/[\r\n]/g, '');
  const unsaved = node => node.value.trim() !== initial(node).trim();

  // Chụp trước khi khung vẽ lại: chữ người dùng đã gõ (khác chữ lúc vẽ) và chỗ con trỏ. Ô không ai gõ thì nhận số mới.
  function capture() {
    const typed = [...boxEl.querySelectorAll(TYPING)].filter(node => !node.matches('select') && node.value !== initial(node))
      .map(node => ({ ...partsOf(node), value: node.value }));
    // Con trỏ ở nút, ô số tiền hay danh sách loại cũng giữ nguyên chỗ.
    const at = boxEl.contains(document.activeElement) && document.activeElement.className ? document.activeElement : null;
    const whole = at && at.selectionStart === 0 && at.selectionEnd === at.value.length;
    return { typed, spot: at && { ...partsOf(at), from: at.selectionStart, to: at.selectionEnd, whole } };
  }
  // Đặt lại sau khi vẽ. Trả chữ ghi chú hay số đang gõ của khoản không còn trong khung (người khác vừa đổi khoản đó).
  function restore({ typed, spot }) {
    const lineNow = item => (item.line === undefined ? undefined : now(item.line));
    const find = item => boxEl.querySelector(keyAt(item.cls, lineNow(item)));
    const lost = [];
    for (const item of typed) {
      const node = find(item);
      if (node) node.value = item.value;
      else if (item.line !== undefined && !boxEl.querySelector(`[data-line="${lineNow(item)}"]`)) lost.push(item.value);
    }
    const back = spot && find(spot);
    if (back) {
      back.focus({ preventScroll: true });
      if (spot.whole && back.value) back.select();
      else if (spot.from != null) back.setSelectionRange(spot.from, spot.to);
    }
    return lost;
  }
  // Thay ruột khung bằng `fill`. `keep`: giữ chữ đang gõ và con trỏ. Lúc gỡ ô cũ trình duyệt bắn change, focusout: đó không phải
  // người dùng rời ô, nên drawing() cho bên nghe biết.
  let drawing = false;
  function redraw(fill, keep) {
    const held = keep ? capture() : null;
    drawing = true;
    fill();
    drawing = false;
    return held ? restore(held) : [];
  }
  // Ghi chú lưu khi rời ô hay Enter, không nghe `change`: trình duyệt bắn nó lúc khung bị vẽ lại (ghi nửa câu), và không bắn khi
  // chữ do trang đặt lại (gõ xong rồi khung vẽ lại thì rời ô không lưu gì). Sang cửa sổ khác thì người dùng chưa rời ô.
  const onLeaveNote = save => boxEl.addEventListener('focusout', event => {
    if (!drawing && event.target.matches('.fee-line-note') && document.hasFocus()) save(event.target);
  });

  // Khoản không lưu được về lại ô nhập để Enter là gửi lại. Số được chọn cả, gõ số khác là thay chứ không nối vào; bấm vào nó cũng
  // chọn cả: để trình duyệt tự đặt con trỏ thì chữ số gõ tiếp nối vào số cũ.
  let returned = null;   // việc có số đang nằm trong ô, chưa ai gõ đè
  function giveBack(job) {
    for (const [name, text] of [['name', job.name], ['amount', String(job.amount)], ['note', job.note]]) {
      const field = boxEl.querySelector(`.fee-add-${name}`);
      if (field) field.value = text;
    }
    returned = job;
    if (document.activeElement.closest?.('.fee-add')) document.activeElement.select?.();
  }
  boxEl.addEventListener('mousedown', event => {
    if (event.target.closest('.fee-sent') && !event.target.closest('button')) event.preventDefault();   // dòng chỉ xem: con trỏ ở yên trong ô
    if (!returned || !event.target.matches('.fee-add-amount')) return;
    event.preventDefault();
    event.target.focus();
    event.target.select();
  });
  boxEl.addEventListener('input', event => { if (event.target.matches('.fee-add-amount')) returned = null; });

  // ---- Việc đã Enter ----
  // { where, targets, what, whose } và: khoản mới { typeId hoặc name, amount, note }, hay khoản có sẵn { line, change }.
  // `where`: khung nào hiện việc này (đích của chuyến, hoặc "batch"). Việc ở lại đây khi khung đóng, nên mở lại vẫn thấy.
  const jobs = [];      // đi lần lượt, jobs[0] đang gửi hay chưa rõ
  let refused = [];     // việc không lưu được, còn nêu tên tới khi người dùng bấm × hay chính khoản đó lưu được
  let running = false;
  const sameFee = (a, b) => a.where === b.where && (a.line
    ? Boolean(b.line) && now(a.line) === now(b.line) && Object.keys(a.change)[0] === Object.keys(b.change)[0]
    : !b.line && a.what === b.what && String(a.targets) === String(b.targets));
  function add(job) {
    if (!job.line) {
      if (returned && sameFee(returned, job)) job.again = returned;   // gửi lại đúng khoản đó: câu báo cũ hết khi có kết quả
      returned = null;
    }
    jobs.push(job);
    next();
  }
  function next() {
    if (running || !jobs.length) return;
    running = true;
    ctx.live.track?.(run(jobs[0]));
  }
  async function run(job) {
    let reply;
    try { reply = await hooks.attempt(job); } catch (problem) { reply = { error: problem.message }; }
    if (!reply.unsure) { finish(reply); return; }
    // Mất mạng (thẻ v360): giữ khóa của lệnh, chờ Thử lại (trong khung hay ở đầu sổ). Việc sau đợi: gửi lại bằng khóa mới là ghi hai lần.
    job.unsure = true;
    api.afterRetry(job.key).then(known => finish(answer(known)));
    hooks.unsure(job);
  }
  // Một việc bị từ chối không giữ việc sau lại: mỗi việc là một khoản riêng. Riêng sổ vừa bị người khác đổi thì việc đang đợi cũng dừng,
  // người gõ chưa thấy sổ mới.
  function finish(reply) {
    for (const job of jobs.splice(0, reply.stale ? jobs.length : 1)) {
      const saved = !reply.error && !reply.cancelled;
      const before = job.again ?? (saved || job.line ? refused.find(item => sameFee(item, job)) : null);
      refused = refused.filter(item => item !== before);
      if (reply.error) refused.push(Object.assign(job, { error: reply.error, unsure: false }));
      hooks.settled(job, reply);
    }
    running = false;
    next();
  }
  const answer = ({ status, result }) => (status === 'saved' ? {} : status === 'stale'
    ? { stale: true, error: 'Sổ vừa thay đổi. Kiểm tra dữ liệu mới rồi thực hiện lại.' } : { error: result?.message || 'Chưa lưu được. Thử lại.' });
  // Chờ ô đang ghi nền, để khóa đọc ngay dưới là khóa của lệnh này. Trả false khi trong lúc chờ có ô bị từ chối. HANG-DOI-GIU-SO-01
  // thay queueDone() bằng afterQueue(): chạy được với cả hai bản.
  async function afterWaiting() {
    const before = api.refusals();
    if (api.afterQueue) return api.afterQueue(before);
    while (api.saving()) await api.queueDone();
    return api.refusals() === before;
  }
  // Gửi lệnh sổ của một việc: {} đã lưu, { error } không lưu, { unsure } chưa rõ.
  async function send(job, submit, action, fields) {
    if (!await afterWaiting()) return { error: 'Một ô vừa sửa không lưu được. Xem lại số rồi làm lại.' };
    if (api.sending?.()) return { error: waitText };   // gửi lúc này bị từ chối ngay, chưa tới máy chủ
    if (api.hasPending()) return { error: 'Còn thao tác khác chưa xong hay chưa rõ đã lưu. Xong việc đó (nút Thử lại ở đầu sổ) rồi làm lại.' };
    const sending = submit(action, fields);
    job.key = api.pendingKey();
    job.version = ctx.snapshot.version;
    const result = await sending, known = job.key ? api.outcomeOf(job.key) : null;
    if (known) return answer(known);
    return job.key && api.pendingKey() === job.key ? { unsure: true } : { error: result?.message || 'Chưa lưu được. Thử lại.' };
  }
  const waitText = 'Lệnh trước đang lưu. Đợi một chút rồi làm lại.';
  // Phần người dùng đã đổi ở khoản có sẵn mà máy chủ chưa xác nhận.
  const onLine = id => jobs.filter(job => job.line && now(job.line) === Number(id));
  // Khoản mới chưa có trong sổ. Đã lưu và sổ đã đọc lại thì khoản thật đang hiện rồi.
  const adding = where => jobs.filter(job => !job.line && job.where === where
    && !(api.outcomeOf(job.key)?.status === 'saved' && ctx.snapshot.version > job.version));

  // Lệnh thay khoản đang chờ tới lượt đọc sổ lúc gửi (lệnh trước có thể vừa thay khoản đó). `change` chỉ nêu phần người dùng đổi,
  // phần còn lại lấy từ khoản lúc gửi. null: không có gì đổi; { error }: khoản không còn.
  function replaceLine(info, id, change) {
    if (info) order(info.target, info.lines);
    const line = info?.lines.find(item => item.id === now(id));
    if (!line) return { error: 'Khoản này không còn trong sổ. Kiểm tra lại rồi làm lại.' };
    const before = { fee_type_id: Number(line.fee_type_id), amount_vnd: String(line.amount_vnd), note: line.note ?? '' };
    const after = { ...before, ...change };
    if (Object.keys(before).every(name => before[name] === after[name])) return null;
    expected.set(line.id, { ...after, note: after.note.trim() });
    return { action: 'feeReplace', fields: { fee_line_id: line.id, ...after },
      items: 'amount_vnd' in change ? [{ info, change: { replace: { lineId: line.id, amountVnd: BigInt(after.amount_vnd) } } }] : [] };
  }

  // ---- Dấu của việc, câu báo ----
  const retryButton = '<button type="button" class="fee-retry" title="Bấm lại không bị ghi hai lần">Thử lại</button>';
  const mark = job => (job.unsure ? retryButton : '<span class="fee-wait">đang lưu</span>');
  const unsureTag = job => (job?.unsure ? '<span class="fee-tag cn-tag is-warning">chưa rõ đã lưu</span>' : '');
  // Khoản mới đã Enter, chưa vào sổ: chỉ xem. Khung nhiều chuyến không có bảng khoản nên khoản đã lưu xong cũng ở lại đó, bỏ dấu.
  const sentRow = (job, saved = false) => `<tr${saved ? '' : ' class="fee-sent"'}><td class="fee-text">${escape(job.name || ctx.feeTypeName(job.typeId))}</td><td class="num">${ctx.model.formatVnd(job.amount)}</td>
    <td class="fee-text">${escape(job.note)}${unsureTag(job)}</td><td>${saved ? '' : mark(job)}</td></tr>`;
  // Câu báo của khung `where`: việc không lưu được, và việc chưa rõ của khung khác (việc của khung này là một dòng trong bảng).
  function messages(where) {
    const other = jobs[0]?.unsure && jobs[0].where !== where ? jobs[0] : null;
    return refused.map((job, at) => (job.where !== where ? '' : `<div class="fee-refused"><p class="fee-error" role="alert">Chưa lưu ${escape(job.what)}: ${escape(job.error)}</p>`
      + `<button type="button" class="fee-dismiss" data-at="${at}" aria-label="Bỏ câu báo ${escape(job.what)}" title="Bỏ câu báo">${CongNoMenu.icon('remove')}</button></div>`)).join('')
      + (other ? `<div class="fee-refused"><p class="fee-error" role="alert">Chưa rõ ${escape(other.what + other.whose)} đã lưu chưa.</p>${retryButton}</div>` : '');
  }
  boxEl.addEventListener('click', async event => {
    const button = event.target.closest?.('.fee-retry');
    if (!button || !jobs[0]?.unsure || api.sending?.() || api.pendingKey() !== jobs[0].key) return;
    button.disabled = true;
    await api.retry();
    if (button.isConnected) button.disabled = false;
  });

  return {
    redraw, drawing: () => drawing, onLeaveNote, unsaved, order, now, replaceLine,
    add, send, giveBack, adding, onLine, waitText, mark, unsureTag, sentRow, messages,
    refused: where => refused.filter(job => job.where === where),
    dismiss: at => refused.splice(at, 1),
    busy: () => jobs.length > 0,
    unsure: () => Boolean(jobs[0]?.unsure),
  };
};
