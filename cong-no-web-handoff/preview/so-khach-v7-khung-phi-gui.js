/* Khung Chi tiết phụ phí: lệnh đang gửi và chữ đang gõ (KHUNG-PHU-PHI-01, SUA-LOI-01). Enter là lệnh rời ô nhập ngay và thành một
 * việc trong `jobs`, khung vẽ nó thành dòng "đang lưu". Vì vậy chữ trong ô nhập luôn là thứ chưa gửi, và câu trả lời của máy chủ chỉ đổi
 * các dòng, không đụng ô đang gõ, không mở hộp nào, không lấy con trỏ. so-khach-v7-fee-ui.js dựng khung và dựng lệnh; nạp trước file đó.
 * `hooks`: attempt(job) gửi một việc; settled(job, reply) khi biết kết quả; isOpen(job) khung của việc đang mở; unsure(job) khi mất kết nối; back() đưa con trỏ về ô đang gõ. */
window.SoKhachV7FeeBox = (boxEl, ctx, hooks) => {
  'use strict';
  const { api, escape } = ctx;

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

  // Khung đang mở thì vẽ lại là so với khung mới rồi chỉ sửa chỗ khác nhau, không dựng lại: ô nhập vẫn là chính nó nên con trỏ, chữ đang gõ, chữ
  // tiếng Việt đang bỏ dấu và danh sách đang thả xuống ở yên. Ô không ai gõ thì nhận số mới.
  // Hai nút là một khi cùng thẻ và lớp đầu; dòng của khoản có sẵn thì theo mã khoản.
  const kind = node => (node.nodeType !== 1 ? '#' : node.dataset.khoan ? `khoản ${now(node.dataset.khoan)}` : `${node.nodeName} ${(node.getAttribute('class') ?? '').split(' ')[0]}`);
  function sync(old, next) {
    if (old.nodeType !== 1) { if (old.data !== next.data) old.data = next.data; return; }
    const typed = old.nodeName === 'INPUT' && old.value !== initial(old);
    for (const { name } of [...old.attributes]) if (name !== 'style' && !next.hasAttribute(name)) old.removeAttribute(name);
    for (const { name, value } of next.attributes) if (old.getAttribute(name) !== value) old.setAttribute(name, value);
    syncInside(old, next);
    if ((old.nodeName === 'SELECT' || old.nodeName === 'INPUT' && !typed) && old.value !== next.value) old.value = next.value;
  }
  function syncInside(old, next) {
    const wants = [...next.childNodes], kinds = wants.map(kind);
    let at = old.firstChild;
    const drop = () => { const gone = at; at = at.nextSibling; gone.remove(); };
    wants.forEach((want, index) => {
      while (at && kind(at) !== kinds[index] && !kinds.includes(kind(at), index)) drop();
      if (!at || kind(at) !== kinds[index]) { old.insertBefore(want, at); return; }
      sync(at, want);
      at = at.nextSibling;
    });
    while (at) drop();
  }
  // `keep`: khung đang mở; không thì thay cả ruột. Lúc gỡ ô cũ trình duyệt bắn change, focusout: đó không phải người dùng rời ô, nên drawing()
  // cho bên nghe biết. Trả chữ ghi chú hay số đang gõ của khoản không còn trong khung (người khác vừa đổi khoản đó).
  let drawing = false;
  function redraw(html, keep) {
    const typed = keep ? [...boxEl.querySelectorAll('input[data-line]')].filter(node => node.value !== initial(node)) : [];
    drawing = true;
    if (keep) { const next = document.createElement('div'); next.innerHTML = html; syncInside(boxEl, next); } else boxEl.innerHTML = html;
    drawing = false;
    nameHeld();
    return typed.filter(node => !node.isConnected && !boxEl.querySelector(`[data-line="${now(node.dataset.line)}"]`)).map(node => node.value);
  }
  // Việc còn đợi ngay trong khung (chưa thành lệnh: đã giao mà chờ, hay đứng sau việc đầu ở hàng việc của khung), nên đầu sổ không tự nêu được. Khung
  // của nó đóng lúc khoản trước chưa rõ thì nêu ở đây, một lần cho mỗi lần đóng.
  function nameHeld() {
    const held = behind() ? [...jobs.slice(1), ...theo.filter(job => !job.id)] : [];
    const news = held.filter(job => !job.named && !hooks.isOpen(job));
    for (const job of held) job.named = !hooks.isOpen(job);
    if (!news.length) return;
    const dau = jobs[0]?.unsure ? `Chưa rõ ${jobs[0].what}${jobs[0].whose} đã lưu chưa. ` : '';   // câu này thay câu đó, nên nêu luôn
    ctx.showNotice(`${dau}Chưa lưu ${news.map(job => job.what + job.whose).join(', ')}: còn đợi khoản chưa rõ, bấm Thử lại.`);
  }
  // Ghi chú lưu khi rời ô hay Enter, không nghe `change`: trình duyệt bắn nó cả lúc ô bị gỡ (ghi nửa câu). Sang cửa sổ khác thì người dùng chưa rời ô.
  const onLeaveNote = save => boxEl.addEventListener('focusout', event => {
    if (!drawing && event.target.matches('.fee-line-note') && document.hasFocus()) save(event.target);
  });

  // Khoản không lưu được về lại ô nhập để Enter là gửi lại. Số được chọn cả, gõ số khác là thay chứ không nối vào; bấm vào nó cũng
  // chọn cả: để trình duyệt tự đặt con trỏ thì chữ số gõ tiếp nối vào số cũ.
  let returned = null;   // việc có số đang nằm trong ô, chưa ai gõ đè
  function giveBack(job, here) {
    for (const [name, text] of [['name', job.name], ['amount', String(job.amount)], ['note', job.note]]) {
      const field = boxEl.querySelector(`.fee-add-${name}`);
      if (field) field.value = text;
    }
    returned = job;
    if (!here) return;   // con trỏ đang ở chỗ khác: để yên đó
    const at = document.activeElement.closest?.('.fee-add') ? document.activeElement : boxEl.querySelector('.fee-add-amount');
    at.focus({ preventScroll: true });
    at.select?.();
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
  // { where, targets, what, whose } và: khoản mới { typeId hoặc name, amount, note }, hay khoản có sẵn { line, change }; `agreed` ở agree().
  // `where`: khung nào hiện việc này (đích của chuyến, hoặc "batch"). Việc ở lại đây khi khung đóng, nên mở lại vẫn thấy.
  const jobs = [];      // đi lần lượt, jobs[0] đang gửi hay chưa rõ
  let refused = [];     // việc không lưu được, còn nêu tên tới khi người dùng bấm × hay chính khoản đó lưu được
  let running = false;
  // Danh sách chuyến theo thứ tự tích (khung và câu hỏi nêu tên chuyến theo thứ tự đó); cùng các chuyến thì tích trước sau thế nào cũng là một.
  const sameTrips = (a, b) => String([...a].sort()) === String([...b].sort());
  const sameFee = (a, b) => a.where === b.where && (a.line
    ? Boolean(b.line) && now(a.line) === now(b.line) && Object.keys(a.change)[0] === Object.keys(b.change)[0]
    : !b.line && a.what === b.what && sameTrips(a.targets, b.targets));
  // Câu ở góc cho khoản không lưu được khi khung của nó đã đóng. Góc chỉ có một câu, câu của lệnh sau (lời từ chối, "Đã lưu.") thay hay tắt
  // nó ngay, nên xong mỗi lượt thì nêu lại đủ các khoản chưa lưu của loạt đang gửi, và của loạt trước nếu câu cũ còn hiện.
  let missed = [], missedText = '';
  const corner = () => { const at = document.querySelector('.cn-toast .live-notice'); return at?.getClientRects().length ? at.textContent : ''; };
  const each = (list, name) => [...new Set(list.map(job => job[name]))].map(value => [value, list.filter(job => job[name] === value)]);
  function tellMissed() {
    missed = missed.filter(job => refused.includes(job) && !hooks.isOpen(job));
    if (!missed.length) return;
    ctx.showNotice(each(missed, 'error').map(([error, same]) =>
      `Chưa lưu ${each(same, 'whose').map(([whose, list]) => list.map(job => job.what).join(', ') + whose).join('; ')}: ${error}`).join(' '));
    missedText = corner();
  }
  // Đúng khoản đã bị từ chối là gửi lại khoản đó: có kết quả thì câu báo cũ hết. Khoản đó đã có việc khác gửi lại thì đây là khoản thứ hai.
  function take(job) {
    if (!running && missed.length && corner() !== missedText) missed = [];   // câu cũ đã tắt: người dùng đã đọc
    if (job.line) return;
    job.again = refused.find(item => sameFee(item, job) && ![...jobs, ...theo].some(other => other.again === item));
    returned = null;
  }
  function add(job) {
    take(job);
    jobs.push(job);
    next();
  }

  // ---- Việc đi qua lõi (NHAP-LIEU-01 chặng 4) ----
  // Mỗi việc là một ý định của lõi: thứ tự, khóa và Thử lại là của lõi với tầng gửi (api.nhapLoi); khung chỉ giữ dòng "đang lưu" và câu báo.
  let theo = [];   // việc đã giao, chưa có kết quả; job.id là mã lệnh (chưa có: đang thêm loại mới)
  function cho(job) { take(job); theo.push(job); }
  // Đợi các việc `truoc` có kết quả (hay rời danh sách). Việc đang đợi vẫn nằm trong `theo`, nên khung vẽ số của nó và trang còn cảnh báo khi đóng.
  const doi = [];
  const xong = truoc => new Promise(resolve => {
    const thu = () => (truoc.some(item => theo.includes(item)) ? doi.push(thu) : resolve());
    thu();
  });
  const bao = () => { for (const thu of doi.splice(0)) thu(); };
  const cungDong = job => theo.filter(item => item !== job && item.targets.some(target => job.targets.includes(target)));
  // Việc đã đợi xong chuyển sang hàng việc của khung, giữ thứ tự gõ. Đợi lượt gửi của lõi xong hẳn đã: lời từ chối của việc trước được đếm
  // sau khi việc đó có kết quả, đi sớm thì việc này tưởng là lời từ chối mới của mình.
  const chuyen = async job => {
    await api.afterQueue?.(api.refusals());
    theo = theo.filter(item => item !== job);
    jobs.push(job);
    next();
    bao();
  };
  function gan(job, id) {
    if (id === null) { theo = theo.filter(item => item !== job); bao(); return; }   // lõi không nhận gì: gõ lại đúng số đang có
    job.id = id;
    api.nhapLoi.nghe(xet);
    xet();
  }
  const ROW_GONE = ['ROW_MOVED', 'TRIP_NOT_FOUND', 'LEGACY_NOT_FOUND'];
  const coreError = ({ code, cau }) => (ROW_GONE.includes(code) ? 'Dòng này vừa chuyển đi hay đã xóa. Xem dưới bảng.'
    : code === 'CELL_CHANGED' || code === 'CELL_STOPPED' ? 'Số ở khoản này vừa đổi. Xem lại số rồi làm lại.' : cau || 'Chưa lưu được. Thử lại.');
  function settle(job, reply) {
    theo = theo.filter(item => item !== job);
    record(job, reply);
    tellMissed();
    bao();
  }
  // Máy chủ từ chối vì số đã thấy, mà Thành tiền của dòng nay khác số người gõ đã đồng ý: nêu đúng lý do đó (câu của fee-ui) và trả số về ô như
  // khoản bị từ chối khác, không phải hai nút "số của tôi / số đang có". Xét lại mỗi khi sổ đọc lại, vì lúc bị từ chối màn còn là sổ cũ.
  function lechThanhTien() {
    for (const job of refused.filter(item => item.xetLech && item.agreed?.size)) {
      // job.xetLech tắt: lượt xet() lồng trong bo() của việc trước đã xử lý việc này rồi.
      const off = job.xetLech && shifted(job, job.targets.map(ctx.feeTarget).filter(Boolean), job.doi);
      if (!off) continue;
      const error = `Thành tiền của ${off.what} đã khác lúc nhập. Làm lại để xem số mới.`;
      const { id } = job;
      Object.assign(job, { error, clash: false, xetLech: false, id: undefined });
      api.nhapLoi.bo(id);   // sau khi đánh dấu: bo() báo lại cho xet() ngay trong lúc gọi
      if (!hooks.isOpen(job)) missed.push(job);
      hooks.settled(job, { error });
      tellMissed();
    }
  }
  function xet() {
    for (const job of theo.filter(item => item.id)) {
      if (!theo.includes(job)) continue;   // record() bỏ câu cũ làm xet() chạy lồng
      const result = api.nhapLoi.ketQua(job.id);
      if (result.ket) {
        const done = result.ket === 'saved' || result.ket === 'same';
        job.xetLech = ['CELL_CHANGED', 'CELL_STOPPED'].includes(result.code);
        settle(job, done ? {} : { error: coreError(result), clash: !job.line && api.nhapLoi.xungDot(job.id) !== null });
      } else if (Boolean(job.unsure) !== result.chuaRo || Boolean(job.dung) !== result.dung) {
        Object.assign(job, { unsure: result.chuaRo, dung: result.dung });
        if (job.unsure) hooks.unsure(job); else hooks.changed();
      }
    }
    lechThanhTien();
    // Khoản đụng số người khác: bản sổ mới về thì câu và hai nút đổi theo.
    for (const job of refused.filter(item => item.clash)) {
      const seen = JSON.stringify(api.nhapLoi.xungDot(job.id));
      if (job.seen === seen) continue;
      job.seen = seen;
      hooks.changed();
    }
  }
  // "Ghi số của tôi" ở khoản đụng số người khác: một ý định mới của lõi, việc về lại danh sách đang lưu. Lõi không nhận thì câu ở lại.
  function writeMine(job) {
    if (!refused.includes(job)) return;
    const id = api.nhapLoi.ghi(job.id);
    if (id === null) return;
    refused = refused.filter(item => item !== job);
    theo.push(Object.assign(job, { error: undefined, clash: false, seen: undefined, again: undefined }));
    gan(job, id);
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
  // Một việc bị từ chối không giữ việc sau lại: mỗi việc là một khoản riêng. Riêng sổ vừa bị người khác đổi hay một ô vừa sửa không lưu được (`all`)
  // thì mọi việc đang đợi cũng dừng, người gõ chưa thấy sổ mới.
  function record(job, reply) {
    // Khoản mới chỉ thay câu báo của khoản nó gửi lại: hai khoản giống nhau gõ liền là hai khoản, khoản này lưu được thì khoản kia vẫn chưa lưu.
    const before = job.line ? refused.find(item => sameFee(item, job)) : job.again;
    refused = refused.filter(item => item !== before);
    if (before?.id) api.nhapLoi?.bo(before.id);   // câu "chưa lưu" lõi còn giữ cho lần trước
    if (reply.error) {
      refused.push(Object.assign(job, { error: reply.error, unsure: false, clash: Boolean(reply.clash) }));
      if (!job.id && !hooks.isOpen(job)) missed.push(job);   // việc của lõi (có id) đã nằm trong danh sách "Chưa lưu …" của trang
    }
    hooks.settled(job, reply);
  }
  function finish(reply) {
    for (const job of jobs.splice(0, reply.all ? jobs.length : 1)) record(job, reply);
    tellMissed();
    running = false;
    next();
  }
  const staleText = 'Sổ vừa thay đổi. Kiểm tra dữ liệu mới rồi thực hiện lại.';
  const answer = ({ status, result }) => (status === 'saved' ? {} : status === 'stale' ? { all: true, error: staleText }
    : { error: result?.message || 'Chưa lưu được. Thử lại.' });
  // Trước khi gửi: chờ ô đang ghi nền, để số đọc sau đó là số của sổ và khóa đọc ở send() là khóa của lệnh này. Trả { error } khi không gửi được.
  // `before`: số lần bị từ chối lúc việc tới lượt. HANG-DOI-GIU-SO-01 thay queueDone() bằng afterQueue(): chạy được với cả hai bản.
  async function ready(before) {
    let free = true;
    if (api.afterQueue) free = await api.afterQueue(before); else while (api.saving()) await api.queueDone();
    if (api.refusals() !== before) return { all: true, error: 'Một ô vừa sửa không lưu được. Xem lại số rồi làm lại.' };
    if (!free) return { all: true, error: staleText };
    if (api.sending?.()) return { error: waitText };   // gửi lúc này bị từ chối ngay, chưa tới máy chủ
    return api.hasPending() ? { error: 'Còn thao tác khác chưa xong hay chưa rõ đã lưu. Xong việc đó (nút Thử lại ở đầu sổ) rồi làm lại.' } : null;
  }
  // Gửi lệnh sổ của một việc, ngay sau ready(): {} đã lưu, { error } không lưu, { unsure } chưa rõ.
  async function send(job, submit, action, fields) {
    if (!action) return sendLine(job, fields);
    const sending = submit(action, fields);
    job.key = api.pendingKey();
    job.version = ctx.snapshot.version;
    const result = await sending, known = job.key ? api.outcomeOf(job.key) : null;
    if (known) return answer(known);
    return job.key && api.pendingKey() === job.key ? { unsure: true } : { error: result?.message || 'Chưa lưu được. Thử lại.' };
  }
  // Lần sửa đã phải đợi trong khung: tới lượt vẫn là ý định của lõi trên khoản đang có (đổi loại xong là mã mới), không phải lệnh ghi thẳng. Số đã thấy
  // đi kèm vì ô đang mở thì bảng chưa vẽ sổ mới, lõi chưa có khoản đó.
  async function sendLine(job, { line, value, note, saw }) {
    const id = ctx.loiViec(on => on.line({ row: job.targets[0], col: `line:${line}` }, value, { note, saw }));
    job.id = id;
    const { ket, code, cau, chuaRo } = await api.nhapLoi.choBiet(id);
    if (chuaRo) { job.key = api.pendingKey(); return { unsure: true }; }   // Thử lại xong thì khung theo, như khoản thêm
    return ket === 'saved' || ket === 'same' ? {} : { error: coreError({ code, cau }) };
  }
  const waitText = 'Lệnh trước đang lưu. Đợi một chút rồi làm lại.';
  // Phần người dùng đã đổi ở khoản có sẵn mà máy chủ chưa xác nhận.
  const onLine = id => [...jobs, ...theo].filter(job => job.line && now(job.line) === Number(id));
  // Việc sổ chưa có. Đã lưu và sổ đã đọc lại thì khoản thật đang hiện rồi.
  const ahead = () => jobs.filter(job => !(api.outcomeOf(job.key)?.status === 'saved' && ctx.snapshot.version > job.version));
  const adding = where => [...ahead(), ...theo].filter(job => !job.line && job.where === where);
  // Khoản sắp được thay qua lõi: nhớ nội dung mới để khoản mang mã mới vẫn đứng đúng chỗ.
  const expect = (id, after) => expected.set(now(id), { ...after, note: after.note.trim() });
  const inOldQueue = id => jobs.some(job => job.line && now(job.line) === Number(id));

  // ---- Thành tiền người gõ đã đồng ý ----
  // Lệnh phí của dòng sổ gốc luôn tính lại Thành tiền = đơn giá + các khoản. Dòng đang khác phép cộng đó thì hỏi lúc Enter (fee-ui, confirmRecount),
  // trước khi việc vào danh sách; tới lượt thì chỉ so lại với số đã đồng ý, không hỏi: lúc đó người dùng có thể đang gõ ở ô khác.
  // Các khoản của chuyến khi mọi việc đang đợi đã ghi xong.
  // Khoản thêm qua lõi đã nằm sẵn trong bản sổ đang vẽ (tầng gửi vá vào); khoản sửa thì chưa.
  const linesAfter = info => [...ahead(), ...theo.filter(job => job.line)].filter(job => job.targets.includes(info.target)).reduce((lines, job) => (job.line
    ? lines.map(line => (line.id === now(job.line) ? { ...line, ...job.change } : line))
    : [...lines, { id: null, fee_type_id: job.typeId, amount_vnd: String(job.amount) }]), info.lines);
  // Dòng vừa bị xóa đơn giá thì không có Thành tiền: null, không trùng số nào đã đồng ý.
  const totalOf = (info, lines, change) => (info.unitPrice == null ? null : ctx.model.feeTotalAfter(info.unitPrice, lines, change));
  // Ghi vào việc Thành tiền sẽ có của từng dòng phải hỏi. Trả các dòng cần hỏi: dòng mà việc đang đợi trước đó đã hỏi thì thôi.
  function agree(job, infos, change) {
    const asked = infos.filter(info => info.countedDiffers);
    job.doi = change;
    const news = asked.filter(info => ![...ahead(), ...theo].some(other => other.agreed?.has(info.target)));
    job.agreed = new Map(asked.map(info => [info.target, totalOf(info, linesAfter(info), change)]));
    return news;
  }
  // Các Thành tiền của một câu hỏi; gọi hàm trả về thì được dòng giờ ra số khác (hoặc không còn trong sổ).
  function sameTotals(items, find) {
    const total = (info, change) => totalOf(info, linesAfter(info), change), seen = items.map(({ info, change }) => total(info, change));
    return () => items.find(({ info, change }, at) => { const fresh = find(info.target); return !fresh || total(fresh, change) !== seen[at]; })?.info;
  }
  // Tới lượt gửi: dòng nào giờ ra số khác số đã đồng ý (người khác vừa đổi dòng, khoản gõ trước bị từ chối).
  const shifted = (job, infos, change) => infos.find(info => (job.agreed.has(info.target)
    ? totalOf(info, info.lines, change) !== job.agreed.get(info.target) : info.countedDiffers));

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
    const replace = { replace: { lineId: line.id, amountVnd: BigInt(after.amount_vnd) } };
    // Đổi loại đi cửa của tầng gửi; sửa số hay ghi chú là số gõ vào khoản (sendLine), người gõ thấy ở đó số khoản đang có. info.amount của dòng sổ gốc là
    // Thành tiền đang hiện.
    if (after.fee_type_id !== before.fee_type_id) {
      const [action, fields] = SoKhachV7LoiGui.doiLoai(line, after.fee_type_id, after.amount_vnd, after.note);
      return { action, fields, change: replace };
    }
    const saw = { state: 'value', vnd: before.amount_vnd, ...(info.payload.legacy_row_id && { counted: String(info.amount) }) };
    return { action: null, fields: { line: line.id, value: after.amount_vnd, note: change.note, saw }, change: replace };
  }

  // ---- Dấu của việc, câu báo ----
  const retryButton = '<button type="button" class="fee-retry" title="Bấm lại không bị ghi hai lần">Thử lại</button>';
  // Khoản đứng sau một khoản chưa rõ thì "chưa lưu". Dòng của khoản có sẵn chỉ có một dấu, nên dấu đó nói cả lần sửa đang đợi phía sau.
  const behind = () => Boolean(jobs[0]?.unsure) || theo.some(job => job.unsure);
  const waits = text => `<span class="fee-wait">${text}</span>`;
  const mark = job => (job.unsure ? retryButton + (job.line && onLine(job.line).length > 1 ? waits('chưa lưu') : '')
    : waits(job.dung || behind() ? 'chưa lưu' : 'đang lưu'));
  const unsureTag = job => (job?.unsure ? '<span class="fee-tag cn-tag is-warning">chưa rõ đã lưu</span>' : '');
  // Khoản mới đã Enter, chưa vào sổ: chỉ xem. Khung nhiều chuyến không có bảng khoản nên khoản đã lưu xong cũng ở lại đó, bỏ dấu.
  const sentRow = (job, saved = false) => `<tr${saved ? '' : ' class="fee-sent"'}><td class="fee-text">${escape(job.name || ctx.feeTypeName(job.typeId))}</td><td class="num">${ctx.model.formatVnd(job.amount)}</td>
    <td class="fee-text">${escape(job.note)}${unsureTag(job)}</td><td>${saved ? '' : mark(job)}</td></tr>`;
  // Khung đứng yên vì chuyến đã rời sổ (fee-ui) không vẽ lại được, nên sửa tại chỗ: câu `why`, và việc đã có kết quả thì hết "đang lưu".
  // Khoản không lưu được nêu ở câu góc, vì isOpen() coi khung này như đã đóng.
  function frozen(where, why) {
    const said = [...boxEl.querySelectorAll('.fee-error[role="alert"]')].at(-1);
    if (said) said.textContent = why;
    boxEl.querySelectorAll('.fee-sent').forEach(row => row.remove());
    boxEl.querySelector('.fee-lines tbody')?.insertAdjacentHTML('beforeend', adding(where).map(job => sentRow(job)).join(''));
    boxEl.querySelectorAll('tr[data-khoan] :is(.fee-wait,.fee-retry)').forEach(mark => { if (!onLine(mark.closest('tr').dataset.khoan).length) mark.remove(); });
  }
  // Câu báo của khung `where`: việc không lưu được, và việc chưa rõ của khung khác (việc của khung này là một dòng trong bảng).
  const refusal = (job, at, text, buttons) => `<div class="fee-refused"><p class="fee-error" role="alert">Chưa lưu ${escape(job.what)}${escape(text)}</p>${buttons
    ?? `<button type="button" class="fee-dismiss" data-at="${at}" aria-label="Bỏ câu báo ${escape(job.what)}" title="Bỏ câu báo">${CongNoMenu.icon('remove')}</button>`}</div>`;
  // Đụng số người khác: số của mình, số đang có và hai lựa chọn, như ở một ô (mục 10). "Sổ đang có" chỉ nói khi màn đã vẽ số của họ.
  function clashed(job, at) {
    const theirs = api.nhapLoi.xungDot(job.id);
    if (!theirs?.doc) return refusal(job, at, `: ${job.error}`);
    const name = ctx.feeTypeName(job.typeId);
    const said = theirs.dang === null ? `sổ không có khoản ${name}` : `sổ đang có ${name} ${ctx.model.formatVnd(BigInt(theirs.dang))}`;
    return refusal(job, at, `: ${said}.`,`${theirs.ghi ? `<button type="button" class="loi-ghi fee-mine" data-at="${at}">Ghi số của tôi</button>` : ''}`
      + `<button type="button" class="loi-giu fee-keep" data-at="${at}">Giữ số đang có</button>`);
  }
  function messages(where) {
    const other = [jobs[0], ...theo].find(job => job?.unsure && job.where !== where) ?? null;
    return refused.map((job, at) => (job.where !== where ? '' : job.clash ? clashed(job, at) : refusal(job, at, `: ${job.error}`))).join('')
      + (other ? `<div class="fee-refused"><p class="fee-error" role="alert">Chưa rõ ${escape(other.what + other.whose)} đã lưu chưa.</p>${retryButton}</div>` : '');
  }
  boxEl.addEventListener('click', async event => {
    const button = event.target.closest?.('.fee-retry');
    if (!button) return;
    // Lệnh của lõi: api.retry() gửi lại đúng thân và khóa tầng gửi đang giữ, như nút Thử lại ở đầu sổ.
    if (!theo.some(job => job.unsure) && (!jobs[0]?.unsure || api.sending?.() || api.pendingKey() !== jobs[0].key)) return;
    button.disabled = true;
    hooks.back();   // ngay lúc bấm: nút này sắp mất, và câu trả lời tới sau không được đụng con trỏ
    await api.retry();
    if (button.isConnected) button.disabled = false;
  });

  return {
    redraw, frozen, drawing: () => drawing, onLeaveNote, unsaved, order, now, replaceLine,
    add, ready, send, agree, shifted, sameTotals, sameTrips, linesAfter, giveBack, adding, onLine, waitText, mark, unsureTag, sentRow, messages,
    cho, gan, settle, xong, chuyen, cungDong, expect, inOldQueue, writeMine, refusedAt: at => refused[at],
    refused: where => refused.filter(job => job.where === where),
    dismiss: at => { const [gone] = refused.splice(at, 1); if (gone?.id) api.nhapLoi?.bo(gone.id); },
    busy: () => jobs.length > 0 || theo.length > 0,
    // Chặn việc mới: chỉ lệnh sổ đi thẳng còn chưa rõ. Khoản chưa rõ của lõi không chặn, khoản sau xếp hàng sau nó. Lệnh đi thẳng gõ lúc đó
    // (nhiều chuyến, đổi loại) vẫn bị ready() trả lại kèm số.
    unsure: () => Boolean(jobs[0]?.unsure),
  };
};

/* Hộp hỏi một câu của phụ phí: trả true khi bấm nút ghi; Thôi hay Esc là false. Chỉ mở ngay sau thao tác của người dùng, vì hộp lấy con trỏ. */
window.SoKhachV7FeeAsk = confirmEl => (body, yes, focus) => {
  'use strict';
  return new Promise(resolve => {
    confirmEl.innerHTML = `<div class="fee-confirm-box">${body}
      <div class="fee-actions"><button type="button" class="fee-no">Thôi</button><button type="button" class="fee-yes">${yes}</button></div></div>`;
    // cong-no-modal.js coi hộp aria-modal đứng sau cùng trong trang là hộp trên cùng, còn lại thành inert: đưa hộp hỏi xuống
    // cuối <body> trước khi hiện, để hộp mở sau nó (khung khác) không làm nó bị inert.
    if (confirmEl.isConnected) document.body.append(confirmEl);
    confirmEl.hidden = false;
    // Hộp nhận bàn phím ngay: để con trỏ ở khung nằm dưới thì Esc bấm liền sau Enter đóng khung đó, còn câu hỏi trơ lại.
    confirmEl.tabIndex = -1;
    confirmEl.focus?.({ preventScroll: true });
    // Nút thì nhận con trỏ sau một nhịp: phím Enter vừa lưu ô không được bấm luôn nút ghi.
    setTimeout(() => confirmEl.querySelector(focus)?.focus(), 0);
    // GHI-CAU-BAO-01: ghi tiêu đề hộp và cách trả lời; click có detail 0 là do phím Enter/Space trên nút đang có tiêu điểm.
    const title = confirmEl.querySelector('h2')?.textContent ?? 'Hộp hỏi phụ phí';
    const close = (answer, how) => {
      window.CongNoGhiCauBao?.report('ask', `${title} → ${how}`);
      confirmEl.hidden = true; confirmEl.innerHTML = ''; confirmEl.onclick = null; confirmEl.onkeydown = null; resolve(answer);
    };
    const by = event => (event.detail === 0 ? 'phím' : 'chuột');
    confirmEl.onclick = event => {
      if (event.target.closest('.fee-yes')) close(true, `${yes} (${by(event)})`);
      else if (event.target.closest('.fee-no')) close(false, `Thôi (${by(event)})`);
      // Hộp hỏi (CHUAN-GIAO-DIEN-01): bấm ra nền không làm gì.
    };
    // Esc chỉ đóng hộp hỏi: không lan lên document, nơi Esc đóng tiếp khung chi tiết nằm dưới.
    confirmEl.onkeydown = event => { if (event.key === 'Escape') { event.stopPropagation(); close(false, 'Thôi (Esc)'); } };
  });
};

// Khoản ngoài bảng tổng hợp không đi qua lệnh tách PS. Mỗi lần chỉ trả lời một ô nguồn.
window.SoKhachV7HintDialog = (ctx, items, verify, opener, feeTypes) => {
  'use strict';
  const { api, customerId, escape, showNotice, snapshot } = ctx;
  const first = items[0], info = ctx.feeTarget(first.target_kind + ':' + first.target_id);
  if (!info) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'ps-hint-detail';
  const label = verify ? 'Cần xác minh' : 'Chờ duyệt';
  const types = (feeTypes ?? []).filter(t => t.active && (!t.system_key || t.system_key === 'other') && t.sign !== 'negative');
  const options = types.map(t => `<option value="${Number(t.id)}">${escape(t.name)}</option>`).join('');
  const trip = [first.book, first.container, info.date, info.row.current?.booking ?? info.row.booking].filter(Boolean).join(' · ');
  const existing = info.lines.map(l => ctx.feeTypeName(l.fee_type_id) + ' ' + CongNoFormat.full(l.amount_vnd)).join(', ');
  const sections = items.map((h, i) => {
    const part = h.pending_fees[0];
    const reason = info.blocked ||
      (!/^[1-9]\d*$/.test(part.amount) ? 'Cần sửa số tiền trên sheet trước khi tính khách.' : '');
    return `<section data-index="${i}"><b>${escape(h.source)}</b>
      <p>${escape([h.date, h.booking, part.amount == null ? 'Chưa rõ số tiền' : CongNoFormat.full(part.amount)].filter(Boolean).join(' · '))}</p>
      <p class="muted">${escape(h.reasons.join(' · '))}</p>
      ${reason ? `<p>${escape(reason)}</p>` : ''}
      ${h.ambiguous ? '<p role="note">Có nhiều dòng cùng ngày, container và cột phí trong tab này. Kiểm tra lại sheet trước khi duyệt để tránh tính trùng.</p>' : ''}
      ${verify && !h.ambiguous ? '<label><input type="checkbox"> Xác nhận đúng chuyến này</label>' : ''}
      <fieldset ${verify || h.ambiguous ? 'disabled' : ''}>
      ${part.fee_type_id || reason ? '' : `<label>Loại phí ghi sổ <select><option value="">Chọn loại phí</option>${options}</select></label>`}
      <div class="ps-pop-actions"><button class="btn" data-choice="waive">Không tính</button>
      <button class="btn primary" data-choice="bill" ${reason || !part.fee_type_id ? 'disabled' : ''}>Tính khách</button></div>
      </fieldset></section>`;
  });
  dialog.innerHTML = `<strong>${label} · ${escape(first.pending_fees[0].name)}</strong><p>Sổ · ${escape(trip)}</p>
    ${existing ? `<p>Đã ghi trên chuyến · ${escape(existing)}</p>` : ''}
    ${sections.join('')}<p role="alert"></p><button class="btn" data-close>Đóng</button>`;
  const cell = opener.closest('td');
  if (cell.matches('.fee-edit') && !cell.querySelector('.ps-mark')) {
    dialog.querySelector('[data-close]').insertAdjacentHTML('beforebegin', '<button class="btn" data-edit>Mở ô nhập phí</button> ');
  }
  const alert = dialog.querySelector('[role="alert"]');
  let busy = false;
  dialog.oncancel = e => { if (busy) e.preventDefault(); };
  dialog.onclose = () => dialog.remove();
  dialog.onchange = e => {
    const section = e.target.closest('section');
    if (e.target.matches('input')) section.querySelector('fieldset').disabled = !e.target.checked;
    if (e.target.matches('select')) section.querySelector('[data-choice="bill"]').disabled = !e.target.value;
  };
  dialog.onclick = api.tracked(async e => {
    const button = e.target.closest('button');
    if (!button || busy || button.disabled) return;
    if (button.hasAttribute('data-edit')) { dialog.close(); if (cell.isConnected) cell.click(); return; }
    if (button.hasAttribute('data-close')) { dialog.close(); return; }
    const section = button.closest('section'), h = items[Number(section.dataset.index)];
    const confirmed = !!section.querySelector('input')?.checked;
    if (verify && !confirmed) return;
    if (!opener.isConnected || ctx.snapshot.version !== snapshot.version || api.notReady()) {
      alert.textContent = api.notReady() || 'Sổ đã đổi. Đóng và mở lại ô phí.'; return;
    }
    const decision = button.dataset.choice, part = h.pending_fees[0];
    const fee = decision === 'bill' ? part.fee_type_id || Number(section.querySelector('select')?.value) : null;
    const total = h.recount ? `\nThành tiền trước VAT sẽ tính lại từ ${CongNoFormat.full(h.recount.before)} thành ${CongNoFormat.full(h.recount.after)} (đơn giá + tất cả phụ phí).` : '';
    if (decision === 'bill' && (!fee || !window.confirm(`Ghi phí ${CongNoFormat.full(part.amount)} · ${ctx.feeTypeName(fee)} cho ${trip}?\n${h.source}${total}`))) return;
    busy = true;
    dialog.querySelectorAll('fieldset').forEach(el => { el.disabled = true; });
    dialog.querySelectorAll('input').forEach(el => { el.disabled = true; });
    alert.textContent = 'Đang lưu…';
    let saved = false;
    try {
      const response = await fetch('/api/v7/ps/decision', { method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({customer_id: customerId, expected_version: snapshot.version, decision, confirmed,
          source_id: h.source_id, recount: h.recount ?? null, target_kind: h.target_kind, target_id: h.target_id, fee_type_id: fee}) });
      const result = await response.json();
      if (!response.ok) { alert.textContent = result.message || 'Chưa lưu. Tải lại sổ để kiểm tra.'; return; }
      saved = true;
      await api.read();
      dialog.close();
      showNotice(fee ? 'Đã tính khách ' + CongNoFormat.full(part.amount) + '.' : 'Đã chọn Không tính. Công nợ giữ nguyên.');
    } catch {
      alert.textContent = (saved ? 'Đã lưu.' : 'Chưa rõ kết quả.') + ' Tải lại sổ để kiểm tra.';
    } finally { busy = false; }
  });
  document.body.append(dialog);
  dialog.showModal();
};
