/* Phần chung của Hỏi đáp (HOI-WEB-01, HOI-MAN-01): phiên hỏi và cách vẽ chữ trả lời, cho khung nổi (hoi-dap.js) và trang
 * Hỏi đáp (hoi-dap-trang.js). Hai nơi đọc cùng một phiên trong sessionStorage của tab, nên mở trang Hỏi đáp từ khung nổi (hay
 * quay lại trang khác) vẫn là một cuộc hỏi: lịch sử 30 dòng, câu đang tra vẫn nhận được trả lời. Đóng tab là hết.
 *
 * Câu hỏi đi qua API (POST /api/v7/hoi) tới bộ não bot hỏi đáp trên máy chủ; phiên hỏi lại kết quả theo mã
 * (GET /api/v7/hoi/tra-loi), mỗi lượt máy chủ chờ tối đa 15 giây. "Thôi chờ" ngừng hỏi lại câu đang tra và hủy lượt đang chờ;
 * câu về muộn bị bỏ. "Báo sai" (POST /api/v7/hoi/bao-sai) chỉ cho câu đã trả lời. "Cuộc mới" xóa lịch sử và gửi "câu mới" để bộ
 * não xóa ngữ cảnh. Không ghi gì lên sổ.
 *
 * Chữ trả lời luôn gán bằng textContent, không HTML: hoi-dap-chu.js chỉ tách chữ thành đoạn, danh sách và số tiền in đậm.
 * Cần cong-no-net.js và hoi-dap-chu.js nạp trước. Mỗi lần phiên đổi (câu mới, câu trả lời, lỗi) thì gọi các hàm đã đăng ký `on`. */
globalThis.HoiDapChung = (() => {
  'use strict';
  const KEY = 'hoi-dap-v1';
  const MAX_ITEMS = 30;
  const MAX_QUESTION = 1000;
  const STALE_MS = 10 * 60 * 1000;          // máy chủ giữ câu trả lời 10 phút
  const LINK = /^\/[a-z0-9-]+\.html(\?[A-Za-z0-9_.~%&=+-]*)?$/;
  const ERRORS = new Set(['loi', 'error']);
  const net = globalThis.CongNoNet;
  const chu = globalThis.HoiDapChu;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const state = load();
  const listeners = new Set();
  const flagging = new Set();                // mã câu đang gửi "Báo sai"
  let polling = false;
  let waitAbort = null;                      // lượt GET câu trả lời đang chờ: Thôi chờ hủy nó ngay

  // `open`, `big`: khung nổi mở không, phóng to không (trang Hỏi đáp không dùng). `pending`: câu đang tra { question, at, ma }.
  function load() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY));
      if (saved && Array.isArray(saved.items)) {
        return { open: saved.open === true, big: saved.big === true, items: saved.items.slice(-MAX_ITEMS), pending: saved.pending ?? null };
      }
    } catch { /* sessionStorage tắt hoặc dữ liệu hỏng: bắt đầu trống */ }
    return { open: false, big: false, items: [], pending: null };
  }

  function save() {
    state.items = state.items.slice(-MAX_ITEMS);
    try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* đầy hoặc bị tắt: vẫn chạy trong trang này */ }
  }

  function changed() {
    for (const listener of listeners) listener();
  }

  function fail(question, message) {
    state.pending = null;
    state.items.push({ k: 'a', text: message, error: true, retry: question });
    save();
    changed();
  }

  function giveUp() {
    const pending = state.pending;
    if (!pending) return;
    state.pending = null;
    waitAbort?.abort();
    state.items.push({ k: 'a', text: 'Đã thôi chờ câu này. Bấm Hỏi lại để hỏi lần nữa.', thoi: true, retry: pending.question });
    save();
    changed();
  }

  // `again`: Hỏi lại câu vừa lỗi; câu hỏi đã có trong lịch sử nên không thêm lần nữa (nút Hỏi lại tự bỏ dòng lỗi trước khi gọi).
  // `pin`: mã màn đã ghim (HOI-MAN-01 mục 5): `question` chỉ là dòng hiện trong cuộc hỏi, máy chủ tra lại màn đó; lỗi thì không có
  // nút Hỏi lại (gửi dòng đó như câu hỏi là sai), câu trả lời mang mã ghim để nút Ghim biết màn này đã ghim.
  async function send(question, again = false, pin = null) {
    question = String(question ?? '').trim().slice(0, MAX_QUESTION);
    if (!question || state.pending) return;
    if (!again) state.items.push({ k: 'q', text: question, at: Date.now() });
    const mine = { question: pin ? null : question, at: Date.now(), ma: null, ghim: pin };
    state.pending = mine;
    save();
    changed();
    try {
      const body = pin ? await net.postJson('/api/v7/hoi/ghim/mo', { id: pin }, { what: 'màn đã ghim' })
        : await net.postJson('/api/v7/hoi', { cau_hoi: question }, { what: 'câu hỏi' });
      if (state.pending !== mine) return;   // đã bấm Thôi chờ trong lúc gửi
      mine.ma = body.ma;
      save();
      poll();
    } catch (error) {
      if (state.pending === mine) fail(mine.question, net.messageOf(error, 'Chưa gửi được câu hỏi. Bấm Hỏi lại.'));
    }
  }

  async function poll() {
    if (polling) return;
    polling = true;
    let misses = 0;
    try {
      while (state.pending?.ma) {
        const { ma, question, ghim } = state.pending;
        waitAbort = new AbortController();
        try {
          const body = await net.fetchJson(`/api/v7/hoi/tra-loi?ma=${encodeURIComponent(ma)}`, { what: 'câu trả lời', signal: waitAbort.signal });
          if (state.pending?.ma !== ma) continue;   // đã thôi chờ (hay đã hỏi câu khác): bỏ câu về muộn
          misses = 0;
          if (!body.xong) { await sleep(500); continue; }   // máy chủ đã chờ tới 15 giây; khi nó trả ngay (đông người) thì nghỉ chút
          const askedAt = state.pending.at;
          state.pending = null;
          const error = ERRORS.has(body.ket_qua);
          state.items.push({ k: 'a', text: String(body.tra_loi ?? ''), notes: Array.isArray(body.ghi_chu) ? body.ghi_chu.map(String) : [],
            link: LINK.test(body.mo ?? '') ? body.mo : null, error, retry: error ? question : null,
            ma: body.ket_qua === 'answered' ? ma : null,   // chỉ câu đã trả lời mới báo sai được
            tra: Math.max(0, Date.now() - askedAt),   // mili giây từ lúc gửi tới lúc nhận: trang Hỏi đáp ghi "Đã tra · N giây"
            man: !error && body.man && typeof body.man === 'object' ? body.man : null,   // màn bot dựng (HOI-MAN-01 mục 4), trang vẽ
            ghim: body.ket_qua === 'answered' && ghim ? ghim : null });   // màn mở từ danh sách ghim
          save();
          changed();
        } catch (error) {
          if (state.pending?.ma !== ma) continue;
          if (error.status === 404) { fail(question, 'Máy chủ vừa khởi động lại nên mất câu này. Bấm Hỏi lại.'); return; }
          misses += 1;
          if (misses >= 3) { fail(question, net.messageOf(error, 'Chưa nhận được câu trả lời. Bấm Hỏi lại.')); return; }
          await sleep(3000);
        }
      }
    } finally {
      polling = false;
      waitAbort = null;
    }
  }

  function startOver() {
    if (state.pending) return;
    state.items = [];
    save();
    changed();
    // Bộ não xóa ngữ cảnh khi nhận "câu mới"; kết quả không cần đọc.
    net.postJson('/api/v7/hoi', { cau_hoi: 'câu mới' }, { what: 'câu hỏi' }).catch(() => {});
  }

  // Trả câu báo lỗi để hiện dưới nút, hoặc null khi đã báo. Không gọi `changed`: nút đổi tại chỗ để focus và chỗ cuộn giữ nguyên.
  async function flag(item) {
    if (!item?.ma || item.flagged || flagging.has(item.ma)) return null;
    flagging.add(item.ma);
    try {
      await net.postJson('/api/v7/hoi/bao-sai', { ma: item.ma }, { what: 'báo sai' });
      item.flagged = true;
      save();
      return null;
    } catch (error) {
      return net.messageOf(error, 'Chưa báo được. Bấm Báo sai lại.');
    } finally {
      flagging.delete(item.ma);
    }
  }

  // 'bat': được hỏi; 'tat': máy chủ báo login này không hỏi được (hay bộ não chưa chạy); 'loi': không đọc được trạng thái.
  // Được hỏi thì câu đang tra còn mã thì hỏi tiếp, câu bị ngắt khi chuyển trang (chưa có mã hay quá 10 phút) thì báo Hỏi lại.
  async function start() {
    if (!net || !chu) return 'loi';
    let status;
    try { status = await net.fetchJson('/api/v7/hoi', { what: 'ô hỏi đáp' }); } catch { return 'loi'; }
    if (status?.bat !== true) return 'tat';
    const pending = state.pending;
    if (pending && (!pending.ma || Date.now() - pending.at > STALE_MS)) {
      fail(pending.question, 'Câu hỏi bị ngắt khi chuyển trang. Bấm Hỏi lại.');
    }
    if (state.pending?.ma) poll();
    return 'bat';
  }

  const waitingSeconds = () => (state.pending ? Math.max(0, Math.round((Date.now() - state.pending.at) / 1000)) : 0);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // Một dòng chữ đã tách: số tiền và chữ **…** in đậm; số tiền dùng chữ số cùng độ rộng.
  function line(target, pieces) {
    for (const piece of pieces) {
      target.append(piece.dam ? el('strong', piece.tien ? 'hoi-dap-tien' : '', piece.chu) : document.createTextNode(piece.chu));
    }
    return target;
  }

  function textNode(text) {
    const box = el('div', 'hoi-dap-chu');
    for (const block of chu.phanTich(text)) {
      let node;
      if (block.loai === 'p') node = line(el('p'), block.doan);
      else {
        node = el(block.loai);
        for (const item of block.muc) {
          const li = line(el('li'), item.doan);
          if (item.so !== undefined) li.value = item.so;
          node.append(li);
        }
      }
      if (block.cach) node.classList.add('cach');
      box.append(node);
    }
    return box;
  }

  return { state, save, on: listener => listeners.add(listener), send, giveUp, startOver, flag, flagging, start, waitingSeconds,
    el, textNode, LINK, MAX_QUESTION };
})();
