(() => {
  'use strict';
  // Trang Bot WeChat (WECHAT-BOT-01 mục 8 và 10, specs/noi-wechat.md): người đang xem nối WeChat của mình, dẫn từng bước một: quét mã,
  // xác nhận trên điện thoại, nhắn câu đầu; nối rồi thì là trạng thái và câu hỏi mẫu (GET/POST /api/v7/noi-wechat; đang quét thì hỏi lại
  // mỗi 2 giây). Mã QR vẽ tại trang (noi-wechat-qr.js), không gửi ra ngoài. Ai được dùng nằm ở trang Người dùng (nguoi-dung-wechat.js).
  const Net = CongNoNet, { esc } = CongNoFormat, Chu = globalThis.HoiDapChu, Qr = globalThis.QrWeb;
  const $ = id => document.getElementById(id);
  const MINE = '/api/v7/noi-wechat';
  const SCAN_MS = 2000, FIRST_MS = 4000;   // đang quét; đã nối mà chưa nhắn câu nào (bước 3)
  const isAdmin = document.documentElement.dataset.role !== 'user';
  const STEPS = ['Quét mã', 'Xác nhận', 'Nhắn thử'];
  const SAMPLES = [...Chu.GOI_Y.slice(0, 2), 'Hôm qua có chuyến nào?'];   // nợ, tiền thu, chuyến
  const FAILS = {
    het_gio: 'Mã đã hết hạn, chưa ai quét.',
    dong: 'Đang có nhiều người cùng quét mã. Đợi một phút rồi thử lại.',
    chua_duoc: 'Quyền dùng bot WeChat của bạn vừa bị tắt.',
    nick_khac: 'WeChat vừa quét đang nối với tài khoản của người khác. Quét bằng WeChat của bạn, hoặc nhờ quản lý tắt người kia trước.',
    ghi: 'Bot chưa lưu được. Thử lại.',
    loi: 'Chưa nối được. Thử lại.',
  };
  const svg = body => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  const ICON = {
    chat: svg('<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z"/><path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1"/>'),
    phone: svg('<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>'),
    tick: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    lock: svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
    off: svg('<path d="M12 8v5M12 16.5v.01"/><circle cx="12" cy="12" r="9"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    scan: svg('<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10"/>'),
    next: svg('<path d="M9 6l6 6-6 6"/>'),
  };
  const WAY = `<div class="nwx-way" role="img" aria-label="Trên điện thoại: mở WeChat, bấm dấu cộng ở góc trên, chọn Quét"><span>${ICON.chat}WeChat</span>${ICON.next}`
    + `<span class="phim">${ICON.plus}</span>${ICON.next}<span class="phim">${ICON.scan}Quét <b lang="zh">扫一扫</b></span></div>`;
  let mine = null, removing = false, busy = false;
  let turn = 0, timer = 0, drawn = '';

  const when = ms => (Chu.ngaySo(ms) === Chu.ngaySo(Date.now()) ? Chu.gio(ms) : `${Chu.gio(ms)} ngày ${Chu.ngay(ms).slice(0, 5)}`);
  const button = (act, label, kind = '') => `<button type="button" class="nwx-btn ${kind}" data-act="${act}">${label}</button>`;
  const acts = (...buttons) => (buttons.length ? `<div class="nwx-acts">${buttons.join('')}</div>` : '');
  const icon = (name, kind = '') => `<span class="nwx-icon ${kind}">${ICON[name]}</span>`;
  const lead = text => `<h2 class="nwx-lead" tabindex="-1">${text}</h2>`;
  const sub = text => `<p class="nwx-sub">${text}</p>`;
  const small = text => `<p class="nwx-small">${text}</p>`;
  const bar = step => `<ol class="nwx-bar" aria-label="Các bước nối">${STEPS.map((name, index) => (index + 1 < step ? `<li class="xong">${name}</li>`
    : index + 1 === step ? `<li class="nay" aria-current="step">${name}</li>` : `<li>${name}</li>`)).join('')}</ol>`;
  // Một màn: bước đang ở (0 là không có thanh bước) và phần thân.
  const screen = (step, ...parts) => `${step ? bar(step) : ''}<div class="nwx-body">${parts.join('')}</div>`;

  function qrSvg(text) {
    const rows = Qr.matrix(text), edge = rows.length + 8;   // viền trắng 4 ô mỗi bên theo chuẩn, thiếu thì máy khó đọc
    return `<svg class="ma" viewBox="-4 -4 ${edge} ${edge}" role="img" aria-label="Mã QR để quét bằng WeChat"><path d="${Qr.path(rows)}"/></svg>`;
  }
  function scanHtml({ tt, ma }) {
    if (tt === 'da_quet') return screen(2, icon('phone'), lead('Bấm xác nhận trên điện thoại'), sub('Trang tự sang bước sau.'), acts(button('thoi', 'Thôi', 'nhe')));
    // Bot trả lời theo quyền xem sổ của login đang mở trang, nên phải nói rõ quét bằng WeChat của ai.
    return screen(1, lead('Quét mã bằng WeChat của bạn'), `<div class="nwx-qr">${tt === 'cho_quet' ? qrSvg(ma) : '<span>Đang lấy mã…</span>'}</div>`, WAY,
      acts(button('thoi', 'Thôi', 'nhe')));
  }

  function linkedHtml(link, fail) {
    const again = label => button('bat_dau', label, 'nhe');
    const remove = link.co_dinh ? [] : [button('hoi-go', 'Gỡ', 'nhe')];
    if (removing) return screen(0, icon('off', 'warn'), lead('Gỡ WeChat này?'), sub('Bot thôi trả lời bạn trong WeChat ngay.'), acts(button('giu', 'Thôi'), button('go', 'Gỡ', 'danger')));
    if (link.het_phien) {
      return screen(0, fail, icon('off', 'bad'), lead('WeChat đã ngắt bot này'), sub('Quét một mã mới là dùng tiếp được.'), button('bat_dau', 'Nối lại', 'primary'), acts(...remove));
    }
    if (link.tt !== 'online') {
      return screen(0, fail, icon('off', 'warn'), lead(link.tt === 'connecting' ? 'Đang kết nối…' : 'Bot đang mất kết nối'),
        sub(mine.kenh ? 'Máy chủ đang tự nối lại, thường trong vài phút. Chờ lâu không được thì quét mã mới.' : 'Kênh WeChat đang không chạy. Báo quản trị kiểm.'),
        acts(button('bat_dau', 'Quét mã mới'), ...remove));
    }
    if (!link.tin_cuoi) {   // bot không tự nhắn trước được: chưa có tin nào thì vẫn còn một bước
      return screen(3, fail, lead('Nhắn thử một câu'), sub('Mở cuộc chat với bot trong WeChat và nhắn:'),
        `<ul class="nwx-chat"><li>${esc(SAMPLES[0])}</li><li class="bot">Bot trả lời ở đây…</li></ul>`, acts(again('Đổi WeChat'), ...remove));
    }
    return screen(0, fail, icon('tick', 'ok'), lead('Đã nối WeChat'), sub(`Tin gần nhất ${when(link.tin_cuoi)}`),
      `<ul class="nwx-chat" aria-label="Hỏi bot những câu như">${SAMPLES.map(text => `<li>${esc(text)}</li>`).join('')}</ul>`, acts(again('Đổi WeChat'), ...remove));
  }

  function mineHtml() {
    const { duoc, kenh, noi, phien } = mine;
    if (phien && phien.tt !== 'loi') return scanHtml(phien);
    const fail = phien ? `<p class="nwx-fail" role="alert">${FAILS[phien.loi] ?? FAILS.loi}</p>` : '';
    if (noi) return linkedHtml(noi, fail);
    if (!duoc) {
      return screen(0, fail, icon('lock'), lead('Bạn chưa được bật bot WeChat'), isAdmin
        ? `${sub('Bật tên bạn ở Quản trị, trang Người dùng.')}<a class="nwx-btn" href="/nguoi-dung.html">Mở trang Người dùng</a>`
        : sub('Nhờ quản lý bật tên bạn, rồi tải lại trang.'));
    }
    if (!kenh) return screen(0, icon('off', 'warn'), lead('Chưa nối được lúc này'), sub('Kênh WeChat đang không chạy. Thử lại sau ít phút.'), button('doc', 'Thử lại'));
    return screen(1, fail, icon('chat'), lead('Nối WeChat của bạn'), sub('Cầm sẵn điện thoại, làm một lần.'),
      '<p class="nwx-sub nwx-dt"><b>Mở trang này trên máy tính:</b> điện thoại không tự quét được màn hình của nó.</p>',
      button('bat_dau', 'Bắt đầu', 'primary'), small('WeChat đang dùng bot khác thì bot đó có thể mất kết nối.'));
  }

  // Chỉ vẽ lại khi có đổi, để mã QR không nháy; đang đứng ở nút nào trong thẻ thì sau khi vẽ đưa con trỏ về nút đó, không còn thì về
  // dòng đầu.
  function draw() {
    const html = mine ? mineHtml() : screen(0, sub('Chưa đọc được trạng thái.'));
    if (drawn === html) return;
    drawn = html;
    const box = $('mine'), inside = box.contains(document.activeElement), act = document.activeElement?.dataset?.act;
    box.innerHTML = html;
    if (inside) (box.querySelector(`button[data-act="${act}"]`) ?? box.querySelector('.nwx-lead'))?.focus();
  }

  function fail(error) {
    const box = $('error');
    box.innerHTML = error ? `<span>${esc(Net.messageOf(error))}</span><button type="button" class="btn" id="retry">Thử lại</button>` : '';
    box.hidden = !error;
    if (error) $('retry').addEventListener('click', poll);
  }

  function take(state) {
    const before = mine;
    mine = state;
    if (before?.phien && !state.phien && state.noi && state.noi.luc !== before.noi?.luc) {
      $('say').textContent = 'Đã nối WeChat. Còn một bước: nhắn thử một câu.';
    }
    if (state.phien?.tt === 'da_quet' && before?.phien?.tt !== 'da_quet') $('say').textContent = 'Đã quét. Bấm xác nhận trên điện thoại.';
    draw();
  }

  // Một lượt hỏi trạng thái; lượt cũ về sau một lần bấm thì bỏ.
  async function poll() {
    const mark = ++turn;
    clearTimeout(timer);
    try {
      const state = await Net.fetchJson(MINE, { what: 'trạng thái WeChat', timeoutMs: 15000 });
      if (mark !== turn) return;
      fail(null);
      take(state);
    } catch (error) {
      if (mark !== turn) return;
      fail(error);
      if (!mine) draw();
    }
    again();
  }
  function again() {
    clearTimeout(timer);
    const scanning = mine?.phien && mine.phien.tt !== 'loi';
    const first = mine?.noi?.tt === 'online' && !mine.noi.het_phien && !mine.noi.tin_cuoi;
    if (scanning || first) timer = setTimeout(poll, scanning ? SCAN_MS : FIRST_MS);
  }

  async function send(body) {
    busy = true;
    turn += 1;   // lượt hỏi đang chạy về sau lệnh này thì bỏ
    clearTimeout(timer);
    try {
      const out = await Net.postJson(MINE, body, { what: 'thay đổi', timeoutMs: 15000 });
      fail(null);
      return out;
    } catch (error) {
      fail(error);
      return null;
    } finally {
      busy = false;
    }
  }

  async function act(name) {
    if (name === 'doc') { await poll(); return; }
    if (name === 'hoi-go' || name === 'giu') { removing = name === 'hoi-go'; draw(); return; }
    const state = await send({ viec: name });
    removing = false;
    if (state) take(state); else draw();
    again();
  }

  $('mine').addEventListener('click', event => {
    const target = event.target.closest('button[data-act]');
    if (target && !busy) act(target.dataset.act);
  });
  poll();
})();
