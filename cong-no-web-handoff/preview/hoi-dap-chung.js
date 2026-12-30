/* Phần chung của trang Hỏi đáp (HOI-WEB-01, HOI-MAN-01): phiên hỏi và cách vẽ chữ trả lời (hoi-dap-trang.js và các phần của nó).
 * Phiên nằm trong sessionStorage của tab, nên sang trang khác rồi quay lại vẫn là một cuộc hỏi: lịch sử 30 dòng, câu đang tra vẫn
 * nhận được trả lời. Đóng tab là hết. Khung chat nổi ở mọi trang đã bỏ 17/12/2026 (AUDIT-UX-1217): Hỏi đáp vào từ menu.
 *
 * Câu hỏi đi qua API (POST /api/v7/hoi) tới bộ não bot hỏi đáp trên máy chủ; phiên hỏi lại kết quả theo mã
 * (GET /api/v7/hoi/tra-loi), mỗi lượt máy chủ chờ tối đa 15 giây. "Thôi chờ" ngừng hỏi lại câu đang tra và hủy lượt đang chờ;
 * câu về muộn bị bỏ. "Báo sai" (POST /api/v7/hoi/bao-sai) chỉ cho câu đã trả lời. Không ghi gì lên sổ.
 *
 * Lịch sử cuộc hỏi (HOI-MAN-01 mục 7): mỗi cuộc có mã (`state.cuoc`, 16 hex, đặt ở câu đầu) gửi kèm từng câu; bộ não giữ ngữ cảnh
 * theo cuộc và lưu cuộc theo login, trang Hỏi đáp liệt kê ở thanh bên trái (hoi-dap-cuoc.js). "Cuộc mới" bỏ mã và về màn chào,
 * cuộc cũ vẫn còn trong danh sách. `openChat` thay cuộc trong tab bằng một cuộc đã lưu.
 *
 * Bước tra (6/12/2026): lượt hỏi lại gửi số bước đã thấy (`&buoc=N`); bot gọi công cụ mới thì máy chủ trả ngay danh sách tên công
 * cụ, trang hiện dần "Tìm sổ khách", "Xem nợ của khách"… như khung chat của Claude Code. `buocTen` đổi tên công cụ ra lời thường.
 * Phần nghĩ (HOI-MAN-01 mục 6): lượt hỏi lại gửi thêm số đoạn nghĩ đã thấy (`&nghi=M`); câu đang tra và câu trả lời giữ các đoạn
 * { sau, chu } (chữ đã che số ở máy chủ) để trang Hỏi đáp xen giữa các bước (hoi-dap-nghi.js).
 *
 * Chữ trả lời luôn gán bằng textContent, không HTML: hoi-dap-chu.js chỉ tách chữ thành đoạn, danh sách và số tiền in đậm.
 * Cần cong-no-net.js và hoi-dap-chu.js nạp trước. Mỗi lần phiên đổi (câu mới, câu trả lời, lỗi) thì gọi các hàm đã đăng ký `on`;
 * có bước tra mới thì gọi các hàm đăng ký `onStep` (vẽ tại chỗ, không vẽ lại cả khung để chỗ cuộn giữ nguyên). */
globalThis.HoiDapChung = (() => {
  'use strict';
  const KEY = 'hoi-dap-v1';
  const MAX_ITEMS = 30;
  const MAX_QUESTION = 1000;
  const STALE_MS = 10 * 60 * 1000;          // máy chủ giữ câu trả lời 10 phút
  const LINK = /^\/[a-z0-9-]+\.html(\?[A-Za-z0-9_.~%&=+-]*)?$/;
  const ERRORS = new Set(['loi', 'error']);
  const MAX_STEPS = 40;
  const MAX_THINKS = 24;                     // đoạn nghĩ mỗi câu, như máy chủ
  const MAX_THINK_CHARS = 1000;
  const TOOL = /^[a-z_]{1,40}$/;
  const CHAT = /^[0-9a-f]{16}$/;
  // Tên công cụ của bot (tools/zalo_bot) → việc nó làm, bằng lời người dùng quen. Tên lạ thì "Tra thêm".
  const STEP_WORDS = {
    tim_khach: 'Tìm sổ khách', tong_quan: 'Xem tổng quan nợ', danh_sach_khach: 'Lọc danh sách khách nợ', no_khach: 'Xem nợ của khách',
    no_theo_thang: 'Xem nợ theo tháng', so_khach_thang: 'Mở sổ khách theo tháng', lich_su_so: 'Xem lịch sử sửa sổ', bang_gia: 'Xem bảng giá',
    bang_thu: 'Xem phiếu thu', hua_tra: 'Xem hứa trả', bao_cao_thang: 'Xem đối chiếu chuyến', lan_cuoi_noi_chuyen: 'Xem lần nhắn gần nhất',
    tim_container: 'Tìm container', tra_tai_lieu: 'Tra quy tắc trong tài liệu', viec_da_lam: 'Xem việc đã làm', may_chay: 'Xem máy chạy',
    doi_xe: 'Xem đội xe', thu_chi: 'Xem thu chi', nhat_ky_web: 'Xem nhật ký web', viec_can_lam: 'Xem việc cần làm', tinh: 'Tính số',
    dung_man: 'Dựng màn', man_co_san: 'Tra và dựng màn', viec_web: 'Xem bảng theo dõi việc', nguoi_dung_web: 'Xem ai dùng web', loai_phu_phi: 'Xem loại phụ phí',
    doc_anh: 'Đọc ảnh gửi kèm', phieu_thu_nhap: 'Soạn phiếu thu nháp', mo_dung_cho: 'Đặt nút mở đúng chỗ',
    chi_tiet_viec: 'Xem việc cần làm của sổ', container_trung: 'Tìm container trùng', no_cuoi_thang: 'Xem tổng nợ cuối tháng',
    khoang_thoi_gian: 'Tính khoảng thời gian', so_cont_khach: 'Đếm cont theo khách',
  };
  const buocTen = name => (Object.hasOwn(STEP_WORDS, name) ? STEP_WORDS[name] : 'Tra thêm');
  const cleanSteps = list => (Array.isArray(list) ? list.filter(name => typeof name === 'string' && TOOL.test(name)).slice(0, MAX_STEPS) : []);
  // Đoạn nghĩ máy chủ gửi → [{ sau, chu }] đúng khuôn, theo thứ tự `sau` (sort ổn định: đoạn cùng chỗ giữ thứ tự về).
  const cleanThinks = list => (Array.isArray(list) ? list
    .filter(item => item && Number.isInteger(item.sau) && item.sau >= 0 && item.sau <= MAX_STEPS && typeof item.chu === 'string' && item.chu.trim())
    .slice(0, MAX_THINKS)
    .map(item => ({ sau: item.sau, chu: item.chu.trim().slice(0, MAX_THINK_CHARS) }))
    .sort((a, b) => a.sau - b.sau) : []);
  // Phiếu thu nháp bot soạn (HOI-LAM-01 mục 1) → [{ khach_id, ten, so_tien_vnd, ngay, tham_chieu }] đúng khuôn, tối đa 4.
  const cleanDrafts = list => (Array.isArray(list) ? list.filter(item => item?.loai === 'phieu_thu' && Number.isInteger(item.khach_id)
      && item.khach_id > 0 && typeof item.ten === 'string' && item.ten.trim() && /^[1-9]\d{0,12}$/.test(item.so_tien_vnd ?? '')
      && (item.ngay === null || /^\d{4}-\d\d-\d\d$/.test(item.ngay ?? '')) && typeof item.tham_chieu === 'string')
    .slice(0, 4).map(item => ({ khach_id: item.khach_id, ten: item.ten.trim().slice(0, 200), so_tien_vnd: item.so_tien_vnd,
      ngay: item.ngay, tham_chieu: item.tham_chieu.slice(0, 500) })) : []);
  // Nút mở đúng chỗ bot đặt (HOI-LAM-01 mục 4) → [{ nhan, link }] đúng khuôn, tối đa 3, link là trang của chính web như nút Mở trang.
  const cleanOpens = list => (Array.isArray(list) ? list.filter(item => typeof item?.nhan === 'string' && item.nhan.trim()
      && LINK.test(item.link ?? '')).slice(0, 3).map(item => ({ nhan: item.nhan.trim().slice(0, 120), link: item.link })) : []);
  // Bấm "Mở sổ để ghi": để phiếu nháp ở sessionStorage rồi mở Sổ khách của sổ đó với ?ghi-phieu=1. Sổ khách (so-khach-v7-entry-ui.js,
  // PHIEU-WEB-01 mục 4) mở khung Ghi phiếu thu, điền sẵn, ghi rõ là từ Hỏi đáp; người tự kiểm rồi bấm Ghi. Nháp dùng một lần, 15 phút.
  function moPhieu(draft) {
    try {
      sessionStorage.setItem('webdebit:phieu-nhap', JSON.stringify({ customerId: draft.khach_id, date: draft.ngay ?? '',
        amount: draft.so_tien_vnd, reference: draft.tham_chieu, at: Date.now(), nguon: 'hoi-dap' }));
    } catch { /* không lưu được thì vẫn mở sổ, khung trống */ }
    location.assign(`/so-khach-v7-live.html?customer=${encodeURIComponent(draft.khach_id)}&ghi-phieu=1`);
  }
  const net = globalThis.CongNoNet;
  const chu = globalThis.HoiDapChu;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const state = load();
  const listeners = new Set();
  const stepListeners = new Set();
  const flagging = new Set();                // mã câu đang gửi "Báo sai"
  let polling = false;
  let waitAbort = null;                      // lượt GET câu trả lời đang chờ: Thôi chờ hủy nó ngay
  // Ảnh gửi kèm (HOI-MAN-01 mục 9) chỉ ở bộ nhớ trang, không vào sessionStorage: câu hỏi chỉ mang cờ `anh`. `thumbs`: câu hỏi → ảnh
  // nhỏ để vẽ; `lastImage`: ảnh của câu gửi gần nhất, để Hỏi lại gửi lại đúng ảnh (tải lại trang thì mất, phải chọn lại ảnh).
  const thumbs = new WeakMap();
  let lastImage = null;

  // `pending`: câu đang tra { question, at, ma, buoc, nghi }.
  // `cuoc`: mã cuộc đang hỏi, null khi chưa hỏi câu nào (câu đầu đặt mã mới).
  function load() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY));
      if (saved && Array.isArray(saved.items)) {
        return { items: saved.items.slice(-MAX_ITEMS), pending: saved.pending ?? null,
          cuoc: CHAT.test(saved.cuoc ?? '') ? saved.cuoc : null };
      }
    } catch { /* sessionStorage tắt hoặc dữ liệu hỏng: bắt đầu trống */ }
    return { items: [], pending: null, cuoc: null };
  }

  // Mã cuộc mới: 8 byte ngẫu nhiên viết hex. Chỉ để nhận ra cuộc của chính login này trên máy chủ, không phải bí mật.
  function newChatId() {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  function save() {
    state.items = state.items.slice(-MAX_ITEMS);
    try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* đầy hoặc bị tắt: vẫn chạy trong trang này */ }
  }

  function changed() {
    for (const listener of listeners) listener();
  }

  function fail(question, message) {
    const image = Boolean(state.pending?.anh);
    state.pending = null;
    state.items.push({ k: 'a', text: message, error: true, retry: question, ...(image ? { anh: true } : {}) });
    save();
    changed();
  }

  function giveUp() {
    const pending = state.pending;
    if (!pending) return;
    state.pending = null;
    waitAbort?.abort();
    state.items.push({ k: 'a', text: 'Đã thôi chờ câu này. Bấm Hỏi lại để hỏi lần nữa.', thoi: true, retry: pending.question,
      ...(pending.anh ? { anh: true } : {}) });
    save();
    changed();
  }

  // `again`: Hỏi lại câu vừa lỗi; câu hỏi đã có trong lịch sử nên không thêm lần nữa (nút Hỏi lại tự bỏ dòng lỗi trước khi gọi).
  // `pin`: mã màn đã ghim (HOI-MAN-01 mục 5): `question` chỉ là dòng hiện trong cuộc hỏi, máy chủ tra lại màn đó; lỗi thì không có
  // nút Hỏi lại (gửi dòng đó như câu hỏi là sai), câu trả lời mang mã ghim để nút Ghim biết màn này đã ghim.
  // `image`: ảnh gửi kèm { loai, du_lieu, url } (hoi-dap-anh.js).
  async function send(question, again = false, pin = null, image = null) {
    question = String(question ?? '').trim().slice(0, MAX_QUESTION);
    if (!question || state.pending) return;
    image = !pin && image?.du_lieu ? image : null;
    if (!again) {
      const asked = { k: 'q', text: question, at: Date.now(), ...(image ? { anh: true } : {}) };
      if (image?.url) thumbs.set(asked, image.url);
      state.items.push(asked);
    }
    lastImage = image;
    state.cuoc ??= newChatId();   // câu đầu của cuộc: đặt mã, bộ não lưu cuộc theo mã này
    const cuoc = state.cuoc;
    const mine = { question: pin ? null : question, at: Date.now(), ma: null, buoc: [], nghi: [], ghim: pin, ...(image ? { anh: true } : {}) };
    state.pending = mine;
    save();
    changed();
    try {
      const body = pin ? await net.postJson('/api/v7/hoi/ghim/mo', { id: pin, cuoc }, { what: 'màn đã ghim' })
        : await net.postJson('/api/v7/hoi', { cau_hoi: question, cuoc, ...tier(), ...(image ? { anh: { loai: image.loai, du_lieu: image.du_lieu } } : {}) },
          { what: 'câu hỏi' });
      if (state.pending !== mine) return;   // đã bấm Thôi chờ trong lúc gửi
      mine.ma = body.ma;
      save();
      poll();
    } catch (error) {
      if (state.pending === mine) fail(mine.question, net.messageOf(error, 'Chưa gửi được câu hỏi. Bấm Hỏi lại.'));
    }
  }

  // Ảnh nhỏ của một câu hỏi đã gửi trong trang này (null nếu không có hay đã tải lại trang); ảnh để Hỏi lại câu có ảnh.
  const anhCua = item => thumbs.get(item) ?? null;
  const anhCuoi = () => lastImage;

  // Mức model quản lý chọn trên trang Hỏi đáp (hoi-dap-quan-ly.js, HOI-MAN-01 mục 8).
  function tier() {
    const chosen = globalThis.HoiDapQuanLy?.muc?.();
    return chosen ? { model: chosen } : {};
  }

  async function poll() {
    if (polling) return;
    polling = true;
    let misses = 0;
    try {
      while (state.pending?.ma) {
        const { ma, question, ghim } = state.pending;
        const seen = cleanSteps(state.pending.buoc).length;
        const thought = cleanThinks(state.pending.nghi).length;
        waitAbort = new AbortController();
        try {
          const body = await net.fetchJson(`/api/v7/hoi/tra-loi?ma=${encodeURIComponent(ma)}&buoc=${seen}&nghi=${thought}`,
            { what: 'câu trả lời', signal: waitAbort.signal });
          if (state.pending?.ma !== ma) continue;   // đã thôi chờ (hay đã hỏi câu khác): bỏ câu về muộn
          misses = 0;
          const steps = cleanSteps(body.buoc);
          const thinks = cleanThinks(body.nghi);
          if (!body.xong) {
            if (steps.length > seen || thinks.length > thought) {   // bot vừa gọi công cụ hay vừa nghĩ: vẽ rồi hỏi lại ngay
              if (steps.length > seen) state.pending.buoc = steps;
              if (thinks.length > thought) state.pending.nghi = thinks;
              save();
              for (const listener of stepListeners) listener();
              continue;
            }
            await sleep(500);   // máy chủ đã chờ tới 15 giây; khi nó trả ngay (đông người) thì nghỉ chút
            continue;
          }
          const askedAt = state.pending.at;
          const doneSteps = steps.length ? steps : cleanSteps(state.pending.buoc);
          const doneThinks = thinks.length ? thinks : cleanThinks(state.pending.nghi);
          const image = Boolean(state.pending.anh);
          state.pending = null;
          const error = ERRORS.has(body.ket_qua);
          state.items.push({ k: 'a', text: String(body.tra_loi ?? ''), notes: Array.isArray(body.ghi_chu) ? body.ghi_chu.map(String) : [],
            link: LINK.test(body.mo ?? '') ? body.mo : null, error, retry: error ? question : null,
            ...(error && image ? { anh: true } : {}),   // Hỏi lại câu có ảnh phải gửi lại ảnh
            ma: body.ket_qua === 'answered' ? ma : null,   // chỉ câu đã trả lời mới báo sai được
            tra: Math.max(0, Date.now() - askedAt),   // mili giây từ lúc gửi tới lúc nhận: trang Hỏi đáp ghi "Đã tra · N giây"
            buoc: error ? [] : doneSteps,              // tên công cụ bot đã gọi: trang Hỏi đáp mở lại được danh sách bước
            nghi: error ? [] : doneThinks,             // đoạn nghĩ (đã che số): trang Hỏi đáp xen giữa các bước
            man: !error && body.man && typeof body.man === 'object' ? body.man : null,   // màn bot dựng (HOI-MAN-01 mục 4), trang vẽ
            viec: body.ket_qua === 'answered' ? cleanDrafts(body.viec) : [],   // phiếu thu nháp (HOI-LAM-01 mục 1): chỉ câu đã trả lời
            moThem: body.ket_qua === 'answered' ? cleanOpens(body.mo_them) : [],   // nút mở đúng chỗ (HOI-LAM-01 mục 4)
            ghim: body.ket_qua === 'answered' && ghim ? ghim : null,   // màn mở từ danh sách ghim
            chiPhi: body.chi_phi && typeof body.chi_phi === 'object' ? body.chi_phi : null });   // chỉ quản lý: hoi-dap-quan-ly.js vẽ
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

  // Cuộc mới: về màn chào với mã cuộc trống (câu sau đặt mã mới, bộ não bắt đầu ngữ cảnh mới). Cuộc vừa rồi vẫn lưu ở máy chủ.
  function startOver() {
    if (state.pending) return;
    state.items = [];
    state.cuoc = null;
    save();
    changed();
  }

  // Một lượt đã lưu (GET /api/v7/hoi/cuoc/xem) → câu hỏi và câu trả lời như lúc vừa về. `luc` của câu trả lời là lúc nhận:
  // trang Hỏi đáp dựa vào đó để không cho Báo sai câu quá một ngày (máy chủ chỉ nhận trong một ngày).
  function fromTurn(turn) {
    const asked = Number.isFinite(turn?.luc) ? turn.luc : null;
    const took = Number.isFinite(turn?.tra) ? Math.max(0, turn.tra) : 0;
    const error = ERRORS.has(turn?.ket_qua);
    const answer = { k: 'a', text: String(turn?.tra_loi ?? ''), notes: Array.isArray(turn?.ghi_chu) ? turn.ghi_chu.map(String) : [],
      link: LINK.test(turn?.mo ?? '') ? turn.mo : null, error, retry: error && !turn?.ghim ? String(turn?.hoi ?? '') : null,
      ma: turn?.ket_qua === 'answered' && typeof turn?.ma === 'string' ? turn.ma : null, tra: took,
      buoc: error ? [] : cleanSteps(turn?.buoc), nghi: error ? [] : cleanThinks(turn?.nghi),
      man: !error && turn?.man && typeof turn.man === 'object' ? turn.man : null, ghim: turn?.ghim ?? null,
      viec: turn?.ket_qua === 'answered' ? cleanDrafts(turn?.viec) : [],
      moThem: turn?.ket_qua === 'answered' ? cleanOpens(turn?.mo_them) : [],
      flagged: turn?.da_bao === true, luc: asked === null ? null : asked + took };
    return [{ k: 'q', text: String(turn?.hoi ?? ''), at: asked }, answer];
  }

  // Mở một cuộc đã lưu thay cuộc đang có trong tab. Đang tra thì không đổi (câu về sau sẽ vào nhầm cuộc): trả false.
  function openChat(chat) {
    if (state.pending || !chat || !CHAT.test(chat.id ?? '') || !Array.isArray(chat.luot)) return false;
    state.items = chat.luot.flatMap(fromTurn).filter(item => item.text).slice(-MAX_ITEMS);
    state.cuoc = chat.id;
    save();
    changed();
    return true;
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

  return { state, save, on: listener => listeners.add(listener), onStep: listener => stepListeners.add(listener), send, giveUp, startOver,
    openChat, flag, flagging, start, waitingSeconds, buocTen, cleanSteps, cleanThinks, cleanDrafts, cleanOpens, moPhieu, el, textNode, anhCua, anhCuoi,
    LINK, CHAT };
})();
