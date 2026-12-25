/* Khung Chi tiết phụ phí: chữ đang gõ và lệnh đang gửi (KHUNG-PHU-PHI-01, SUA-LOI-01). Máy chủ trả lời lúc nào cũng được, nên:
 * câu trả lời chỉ đổi số, không thay chữ đang gõ và không kéo con trỏ đi; lệnh của khung đi lần lượt; khoản sửa xong đứng nguyên chỗ.
 * so-khach-v7-fee-ui.js dựng khung và lệnh. Nạp trước file đó. */
window.SoKhachV7FeeBox = (boxEl, ctx) => {
  'use strict';
  const { api, escape } = ctx;
  const TYPING = '.fee-add-type,.fee-add-name,.fee-add-amount,.fee-add-note,.fee-line-amount,.fee-line-note';
  // Một ô của khung nhận ra bằng lớp đầu và id khoản (dòng thêm khoản không có id).
  const keyAt = (cls, line) => `.${cls}${line === undefined ? '' : `[data-line="${line}"]`}`;
  const partsOf = node => ({ cls: node.className.split(' ')[0], line: node.dataset.line });
  const keyOf = node => keyAt(partsOf(node).cls, node.dataset.line);

  // Thay một khoản là hủy khoản cũ và ghi khoản mới (id mới, máy chủ trả khoản theo id), nên khung tự giữ thứ tự: khoản mới đứng
  // đúng chỗ khoản cũ, bấm lại chỗ đó vẫn là khoản đó.
  const orders = new Map();     // đích → id khoản theo thứ tự đang hiện
  const expected = new Map();   // id khoản đang được thay → khoản mới mà lệnh vừa gửi sẽ tạo ra
  const renamed = new Map();    // id cũ → id mới
  const sent = new Map();       // khóa ô → số của lệnh đang mang đúng chữ trong ô
  const now = id => { let at = Number(id); while (renamed.has(at)) at = renamed.get(at); return at; };
  const matches = (line, want) => Number(line.fee_type_id) === want.fee_type_id && String(line.amount_vnd) === want.amount_vnd
    && (line.note ?? '').trim() === want.note;
  function replaced(old, next) {
    renamed.set(old, next);
    expected.delete(old);
    for (const cls of ['fee-line-amount', 'fee-line-note']) {
      const mine = sent.get(keyAt(cls, old));
      if (mine !== undefined) { sent.delete(keyAt(cls, old)); sent.set(keyAt(cls, next), mine); }
    }
  }
  // Khoản không còn vẫn giữ chỗ: lệnh xóa bị từ chối thì khoản quay lại đúng chỗ cũ.
  function order(target, lines) {
    const before = orders.get(target) ?? [];
    const fresh = lines.filter(line => !before.includes(line.id));
    const shown = [], slots = [];
    for (const id of before) {
      let line = lines.find(item => item.id === id);
      const want = !line && expected.get(id);
      const at = want ? fresh.findIndex(item => item.id != null && matches(item, want)) : -1;
      if (at >= 0) { [line] = fresh.splice(at, 1); replaced(id, line.id); }
      if (line) shown.push(line);
      slots.push(line ? line.id : id);
    }
    orders.set(target, [...slots, ...fresh.map(line => line.id).filter(id => id != null)]);
    return [...shown, ...fresh];
  }

  // Ô một dòng tự bỏ dấu xuống dòng của ghi chú cũ, nên bỏ ở bản gốc khi so.
  const initial = node => node.defaultValue.replace(/[\r\n]/g, '');
  const unsaved = node => !sent.has(keyOf(node)) && node.value.trim() !== initial(node).trim();

  // Chụp trước khi khung vẽ lại: chữ người dùng đã gõ (khác chữ lúc vẽ) và chỗ con trỏ. Ô không ai gõ thì nhận số mới.
  function capture() {
    const typed = [...boxEl.querySelectorAll(TYPING)].filter(node => !node.matches('select') && node.value !== initial(node))
      .map(node => ({ ...partsOf(node), value: node.value, carried: sent.has(keyOf(node)) }));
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
      else if (!item.carried && item.line !== undefined && !boxEl.querySelector(`[data-line="${lineNow(item)}"]`)) lost.push(item.value);
    }
    const back = spot && find(spot);
    if (back) {
      back.focus({ preventScroll: true });
      if (spot.whole && back.value) back.select();
      else if (spot.from != null) back.setSelectionRange(spot.from, spot.to);
    }
    return lost;
  }

  // Lệnh đi lần lượt. Một lệnh không lưu được thì lệnh xếp sau nó không tự gửi: người gõ nó lúc chưa thấy câu báo.
  let chain = Promise.resolve(), refusals = 0, ticket = 0, waiting = 0;
  function queue(run, dropped) {
    const seen = refusals;
    waiting += 1;
    const result = chain.then(async () => {
      if (seen !== refusals) { dropped(); return false; }
      const saved = await run();
      if (!saved) refusals += 1;
      return saved;
    }).finally(() => { waiting -= 1; });
    chain = result.catch(() => { refusals += 1; });
    return result;
  }

  // Lệnh thay khoản đang chờ tới lượt đọc sổ lúc gửi (lệnh trước có thể vừa thay khoản đó). `change` chỉ nêu phần người dùng đổi,
  // phần còn lại lấy từ khoản lúc gửi. null: không có gì đổi; { error }: khoản không còn.
  function replaceLine(info, id, change, preview) {
    if (info) order(info.target, info.lines);
    const line = info?.lines.find(item => item.id === now(id));
    if (!line) return { error: 'Khoản này không còn trong sổ. Kiểm tra lại rồi làm lại.' };
    const before = { fee_type_id: Number(line.fee_type_id), amount_vnd: String(line.amount_vnd), note: line.note ?? '' };
    const after = { ...before, ...change };
    if (Object.keys(before).every(name => before[name] === after[name])) return null;
    return { action: 'feeReplace', fields: { fee_line_id: line.id, ...after },
      items: preview ? [{ info, change: { replace: { lineId: line.id, amountVnd: BigInt(after.amount_vnd) } } }] : [] };
  }

  // Mất mạng (thẻ v360): chưa rõ đã lưu thì không phải "chưa lưu". Khung giữ khóa lệnh của mình, hỏi đúng khóa đó và chờ Thử lại
  // (trong khung hay ở đầu sổ). Còn chờ thì không gửi lệnh nào nữa: gửi lại bằng khóa mới là ghi hai lần.
  const waitText = 'Lệnh trước đang lưu. Đợi một chút rồi làm lại.';
  const errorOf = ({ status, result }) => {
    if (status === 'saved') return '';
    return status === 'stale' ? 'Sổ vừa thay đổi. Kiểm tra dữ liệu mới rồi thực hiện lại.' : result?.message || 'Chưa lưu được. Thử lại.';
  };
  let unsure = null;   // { key, what }
  // Chờ ô đang ghi nền, để khóa đọc ngay dưới là khóa của lệnh này. Trả false khi trong lúc chờ có ô bị từ chối. HANG-DOI-GIU-SO-01
  // thay queueDone() bằng afterQueue(): chạy được với cả hai bản.
  async function afterWaiting() {
    const refused = api.refusals();
    if (api.afterQueue) return api.afterQueue(refused);
    while (api.saving()) await api.queueDone();
    return api.refusals() === refused;
  }
  // Gửi một lệnh sổ. { error: '' } đã lưu, { error } không lưu, { key } chưa rõ.
  async function send(submit, action, fields) {
    if (!await afterWaiting()) return { error: 'Một ô vừa sửa không lưu được. Xem lại số rồi làm lại.' };
    if (api.sending?.()) return { error: waitText };   // gửi lúc này bị từ chối ngay, chưa tới máy chủ
    if (api.hasPending()) return { error: 'Còn thao tác khác chưa xong hay chưa rõ đã lưu. Xong việc đó (nút Thử lại ở đầu sổ) rồi làm lại.' };
    const sending = submit(action, fields), key = api.pendingKey();
    const result = await sending;
    const known = key ? api.outcomeOf(key) : null;
    if (known) return { error: errorOf(known) };
    if (key && api.pendingKey() === key) return { key };
    return { error: result?.message || 'Chưa lưu được. Thử lại.' };
  }
  // Chờ lệnh `key` có kết quả rồi gọi done(câu lỗi, rỗng là đã lưu).
  function hold(key, what, done) {
    unsure = { key, what };
    api.afterRetry(key).then(known => { unsure = null; done(errorOf(known)); });
  }
  const unsureHtml = () => (unsure ? `<span class="fee-unsure">Chưa rõ ${escape(unsure.what)} đã lưu chưa (mất kết nối). Bấm Thử lại: không bị ghi hai lần. <button type="button" class="fee-retry">Thử lại</button></span>` : '');
  boxEl.addEventListener('click', async event => {
    const button = event.target.closest?.('.fee-retry');
    if (!button || !unsure || api.sending?.() || api.pendingKey() !== unsure.key) return;
    button.disabled = true;
    await api.retry();
    if (button.isConnected) button.disabled = false;
  });

  // Thay ruột khung bằng `fill`. `keep`: giữ chữ đang gõ và con trỏ. Lúc gỡ ô cũ trình duyệt bắn change, focusout: đó không phải
  // người dùng rời ô, nên drawing() cho bên nghe biết.
  let drawing = false;
  function redraw(fill, keep) {
    const held = keep ? capture() : null;
    drawing = true;
    fill();
    drawing = false;
    const lost = held ? restore(held) : [];
    const amount = boxEl.querySelector('.fee-add-amount');
    if (amount && sent.has(keyOf(amount))) addButton().disabled = true;
    return lost;
  }
  const addButton = () => boxEl.querySelector('.fee-add [type="submit"]');
  boxEl.addEventListener('input', event => {
    if (!event.target.matches(TYPING)) return;
    sent.delete(keyOf(event.target));
    if (event.target.matches('.fee-add-amount')) addButton().disabled = false;
  });
  // Ghi chú lưu khi rời ô hay Enter, không nghe `change`: trình duyệt bắn nó lúc khung bị vẽ lại (ghi nửa câu), và không bắn khi
  // chữ do trang đặt lại (gõ xong rồi khung vẽ lại thì rời ô không lưu gì). Sang cửa sổ khác thì người dùng chưa rời ô.
  const onLeaveNote = save => boxEl.addEventListener('focusout', event => {
    if (!drawing && event.target.matches('.fee-line-note') && document.hasFocus()) save(event.target);
  });

  return {
    TYPING,
    redraw,
    drawing: () => drawing,
    onLeaveNote,
    replaceLine,
    now,
    order,
    queue,
    busy: () => waiting > 0,
    waitText,
    send,
    hold,
    unsure: () => Boolean(unsure),
    unsureHtml,
    expect: (id, want) => expected.set(Number(id), { ...want, note: (want.note ?? '').trim() }),
    ticket: () => (ticket += 1),
    // Chữ đang trong ô đi cùng lệnh `mine`: chưa gõ đè thì không tính là chưa lưu, Enter lặp không gửi lại.
    carry: (node, mine) => sent.set(keyOf(node), mine),
    carried: node => sent.has(keyOf(node)),
    unsaved,
    // Lệnh xong. Đã lưu: ô còn nguyên chữ đã gửi thì về chữ của sổ. Không lưu: chữ ở lại và lại là chưa lưu.
    finish(mine, saved) {
      for (const [key, owner] of sent) {
        if (owner !== mine) continue;
        sent.delete(key);
        const node = saved && boxEl.querySelector(key);
        if (node) node.value = node.defaultValue;
      }
    },
    // Khung mở cho chuyến khác: chữ cũ không còn.
    forget: () => sent.clear(),
  };
};
