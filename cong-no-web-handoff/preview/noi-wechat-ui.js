(() => {
  'use strict';
  // Trang Nối WeChat (WECHAT-BOT-01 mục 8, specs/noi-wechat.md). Thẻ trên: người đang xem quét mã để hỏi bot từ WeChat của mình
  // (GET/POST /api/v7/noi-wechat; đang quét thì hỏi lại mỗi 2 giây). Thẻ dưới chỉ quản lý: ai được dùng (GET/POST
  // /api/v7/admin/noi-wechat). Mã QR vẽ tại trang (noi-wechat-qr.js), không gửi ra ngoài.
  const Net = CongNoNet, { esc } = CongNoFormat, Chu = globalThis.HoiDapChu, Qr = globalThis.QrWeb;
  const $ = id => document.getElementById(id);
  const MINE = '/api/v7/noi-wechat', PEOPLE = '/api/v7/admin/noi-wechat';
  const SCAN_MS = 2000, FIRST_MS = 5000;   // đang quét; vừa nối xong, chờ câu nhắn đầu tiên
  const isAdmin = document.documentElement.dataset.role !== 'user';
  const FAILS = {
    het_gio: 'Mã đã hết hạn mà chưa ai quét. Bấm nút bên dưới để lấy mã mới.',
    dong: 'Đang có nhiều người cùng quét mã. Đợi một phút rồi bấm lại.',
    chua_duoc: 'Quyền dùng bot WeChat của bạn vừa bị tắt.',
    nick_khac: 'WeChat vừa quét đang nối với tài khoản của người khác. Quét bằng WeChat của bạn, hoặc nhờ quản lý tắt người kia trước.',
    ghi: 'Bot chưa lưu được. Bấm nút bên dưới để thử lại.',
    loi: 'Chưa nối được. Bấm nút bên dưới để thử lại.',
  };
  const TICK = '<svg class="tich" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7.5 12.5l3 3 6-6.5"/></svg>';
  const HOW = 'mở WeChat, bấm dấu <b>+</b> ở góc trên, chọn <b>Quét</b> (扫一扫)';
  let mine = null, people = null, asking = null, removing = false, justLinked = false, busy = false;
  let turn = 0, timer = 0;
  const drawn = { mine: '', people: '' };

  const short = login => String(login ?? '').split('@')[0] || '—';
  const when = ms => (Chu.ngaySo(ms) === Chu.ngaySo(Date.now()) ? Chu.gio(ms) : `${Chu.gio(ms)} ngày ${Chu.ngay(ms).slice(0, 5)}`);
  const button = (act, label, kind = '') => `<button type="button" class="nwx-btn ${kind}" data-act="${act}">${label}</button>`;
  const acts = (...buttons) => `<div class="nwx-acts">${buttons.join('')}</div>`;
  const lead = (text, dot = '') => `<p class="nwx-lead" tabindex="-1">${dot ? `<span class="nwx-dot ${dot}" aria-hidden="true"></span>` : ''}${text}</p>`;
  const list = items => `<ol class="nwx-steps">${items.map(item => `<li>${item}</li>`).join('')}</ol>`;

  // Tình trạng một WeChat đang nối → [màu dấu tròn, chữ cho thẻ của mình, chữ cho bảng].
  function health(link) {
    if (link.het_phien) return ['bad', 'WeChat đã ngắt bot này', 'Mất kết nối, cần quét lại'];
    if (link.tt === 'online') return ['ok', 'Đã nối', 'Đã nối'];
    if (link.tt === 'connecting') return ['warn', 'Đang kết nối…', 'Đang kết nối…'];
    return ['warn', 'Bot đang mất kết nối', 'Đang mất kết nối'];
  }

  function scanHtml({ tt, ma }) {
    const box = tt === 'cho_quet' ? qrSvg(ma) : tt === 'da_quet' ? `${TICK}<span>Đã quét</span>` : '<span>Đang lấy mã…</span>';
    const right = tt === 'da_quet'
      ? lead('Bấm xác nhận trên điện thoại') + '<p class="nwx-hint">Trang tự chuyển khi điện thoại xác nhận xong.</p>'
      : lead('Quét mã này bằng WeChat của bạn')
        + list([`Trên điện thoại: ${HOW}.`, 'Quét mã rồi bấm xác nhận trên điện thoại.'])
        + '<p class="nwx-hint">Chỉ quét bằng WeChat của chính bạn: bot trả lời theo quyền xem sổ của bạn. Mã tự đổi khi hết hạn.</p>';
    return `<div class="nwx-scan"><div class="nwx-qr">${box}</div><div>${right}${acts(button('thoi', 'Thôi'))}</div></div>`;
  }
  function qrSvg(text) {
    const rows = Qr.matrix(text), edge = rows.length + 8;   // viền trắng 4 ô mỗi bên theo chuẩn, thiếu thì máy khó đọc
    return `<svg class="ma" viewBox="-4 -4 ${edge} ${edge}" role="img" aria-label="Mã QR để quét bằng WeChat"><path d="${Qr.path(rows)}"/></svg>`;
  }

  function linkedHtml(link) {
    const [dot, title] = health(link);
    const since = [link.luc && `Nối lúc ${when(link.luc)}`, link.tin_cuoi && `tin gần nhất ${when(link.tin_cuoi)}`].filter(Boolean).join(' · ');
    const head = lead(title, dot) + (since ? `<p class="nwx-sub">${since}</p>` : '');
    if (removing) {
      return `${head}<p class="nwx-hint">Gỡ WeChat này? Bot thôi trả lời bạn trong WeChat ngay.</p>${acts(button('giu', 'Thôi'), button('go', 'Gỡ', 'danger'))}`;
    }
    const rest = link.co_dinh ? [] : [button('hoi-go', 'Gỡ')];
    if (link.het_phien) return `${head}<p class="nwx-hint">Quét lại một mã mới là dùng tiếp được.</p>${acts(button('bat_dau', 'Nối lại', 'primary'), ...rest)}`;
    if (link.tt !== 'online') {
      const why = mine.kenh ? 'Máy chủ đang tự nối lại, thường trong vài phút. Chờ lâu không được thì quét mã mới.' : 'Kênh WeChat đang không chạy. Báo quản trị kiểm.';
      return `${head}<p class="nwx-hint">${why}</p>${acts(button('bat_dau', 'Quét mã mới'), ...rest)}`;
    }
    const samples = `<ul class="nwx-samples">${Chu.goiY('noi-wechat', '').map(text => `<li>${esc(text)}</li>`).join('')}</ul>`;
    const next = link.tin_cuoi ? '<p class="nwx-hint">Hỏi bot trong WeChat như nhắn tin cho một người, ví dụ:</p>'
      : '<p class="nwx-hint"><b>Còn một bước:</b> mở cuộc chat với bot trong WeChat và nhắn câu đầu tiên. Bot không tự nhắn trước được. Ví dụ:</p>';
    return `${head}${next}${samples}${acts(button('bat_dau', 'Nối WeChat khác'), ...rest)}`;
  }

  function mineHtml() {
    const { duoc, kenh, noi, phien } = mine;
    if (phien && phien.tt !== 'loi') return scanHtml(phien);
    const fail = phien ? `<p class="nwx-fail" role="alert">${FAILS[phien.loi] ?? FAILS.loi}</p>` : '';
    if (noi) return fail + linkedHtml(noi);
    if (!duoc) {
      return lead('Bạn chưa được bật bot WeChat') + `<p class="nwx-hint">${isAdmin ? 'Bật tên bạn ở danh sách bên dưới rồi nối.'
        : 'Nhờ quản lý mở trang này và bật tên bạn, rồi tải lại trang.'}</p>`;
    }
    if (!kenh) return `${lead('Chưa nối được lúc này')}<p class="nwx-hint">Kênh WeChat đang không chạy. Thử lại sau ít phút.</p>${acts(button('doc', 'Thử lại'))}`;
    return fail + lead('Hỏi công nợ ngay trong WeChat, như nhắn tin cho một người')
      + list(['Bấm <b>Nối WeChat</b>, mã hiện ngay ở đây.', `Trên điện thoại: ${HOW}, quét mã rồi bấm xác nhận.`, 'Nhắn câu hỏi đầu tiên cho bot trong WeChat.'])
      + '<p class="nwx-hint">Nếu WeChat của bạn đang dùng một bot khác, bot đó có thể mất kết nối.</p>'
      + '<p class="nwx-hint nwx-dt">Bạn đang mở trên điện thoại: hãy mở trang này trên máy tính, vì điện thoại không tự quét được màn hình của chính nó.</p>'
      + acts(button('bat_dau', 'Nối WeChat', 'primary'));
  }

  // Chỉ vẽ lại khi có đổi, để mã QR không nháy; đang đứng ở nút nào trong khối thì sau khi vẽ đưa con trỏ về dòng trạng thái.
  function paint(id, html) {
    if (drawn[id] === html) return;
    drawn[id] = html;
    const box = $(id), inside = box.contains(document.activeElement);
    const act = document.activeElement?.dataset?.act, who = document.activeElement?.dataset?.ai;
    box.innerHTML = html;
    if (!inside) return;
    const same = [...box.querySelectorAll('button')].find(item => item.dataset.act === act && item.dataset.ai === who);
    (same ?? box.querySelector('[data-focus]') ?? box.querySelector('.nwx-lead'))?.focus();
  }
  const draw = () => { if (mine) paint('mine', mineHtml()); if (people) drawPeople(); };

  function fail(error) {
    const box = $('error');
    box.innerHTML = error ? `<span>${esc(Net.messageOf(error))}</span><button type="button" class="btn" id="retry">Thử lại</button>` : '';
    box.hidden = !error;
    if (error) $('retry').addEventListener('click', load);
  }

  function take(state) {
    const before = mine;
    mine = state;
    if (before?.phien && !state.phien && state.noi && state.noi.luc !== before.noi?.luc) {
      justLinked = true;
      $('say').textContent = 'Đã nối WeChat.';
      loadPeople();
    }
    if (state.phien?.tt === 'da_quet' && before?.phien?.tt !== 'da_quet') $('say').textContent = 'Đã quét. Bấm xác nhận trên điện thoại.';
    if (state.noi?.tin_cuoi) justLinked = false;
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
      if (!mine) paint('mine', '<p class="nwx-note">Chưa đọc được trạng thái.</p>');
    }
    again();
  }
  function again() {
    clearTimeout(timer);
    const scanning = mine?.phien && mine.phien.tt !== 'loi';
    if (scanning || justLinked) timer = setTimeout(poll, scanning ? SCAN_MS : FIRST_MS);
  }

  async function send(url, body, what) {
    busy = true;
    turn += 1;   // lượt hỏi đang chạy về sau lệnh này thì bỏ
    clearTimeout(timer);
    try {
      const out = await Net.postJson(url, body, { what, timeoutMs: 15000 });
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
    const state = await send(MINE, { viec: name }, 'thay đổi');
    removing = false;
    if (state) take(state); else draw();
    if (state && name === 'go') loadPeople();
    again();
  }

  // ---- Ai được dùng (quản lý) ----
  function statusHtml(row) {
    if (row.noi) {
      const [dot, , text] = health(row.noi);
      return `<span class="nwx-st"><span class="nwx-dot ${dot}" aria-hidden="true"></span>${text}${row.noi.tin_cuoi ? ` · tin gần nhất ${when(row.noi.tin_cuoi)}` : ''}</span>`;
    }
    const by = row.boi ? ` title="${esc(short(row.boi))} bật lúc ${esc(when(row.luc))}"` : '';
    return `<span class="nwx-st off"${by}>${row.duoc ? 'Đã bật, chưa nối' : 'Chưa bật'}</span>`;
  }
  function rowHtml(row) {
    const name = esc(row.ten || short(row.login)), login = esc(row.login);
    if (asking === row.login) {
      return `<div class="nwx-row hoi" role="group" aria-label="Tắt ${name}"><span>Tắt <b>${name}</b>? Bot thôi trả lời họ trong WeChat ngay, muốn dùng lại phải quét mã mới.</span>`
        + `<div class="nwx-acts"><button type="button" class="nwx-btn" data-focus data-act="thoi" data-ai="${login}">Thôi</button>`
        + `<button type="button" class="nwx-btn danger" data-act="tat" data-ai="${login}">Tắt</button></div></div>`;
    }
    const me = row.me ? '<span class="nwx-me">Bạn</span>' : '';
    const toggle = row.co_dinh ? '<span class="nwx-fixed" title="Thêm trong cấu hình máy chủ, không đổi trên web">Cố định</span>'
      : `<button type="button" class="nwx-gat" role="switch" aria-checked="${row.duoc}" aria-label="${name} được dùng bot WeChat" data-act="gat" data-ai="${login}"><i aria-hidden="true"></i></button>`;
    return `<div class="nwx-row"><div class="nwx-who"><b>${name}${me}</b><span>${login}${row.vao_web ? '' : ' · không còn vào được web'}</span></div>${statusHtml(row)}${toggle}</div>`;
  }
  function drawPeople() {
    const rows = [...people.nguoi].sort((a, b) => b.duoc - a.duoc);   // người đã bật lên đầu, còn lại giữ thứ tự trang Người dùng
    $('people-count').textContent = `${rows.filter(row => row.duoc).length} người bật · ${rows.filter(row => row.noi).length} đã nối`;
    paint('people', rows.map(rowHtml).join('') || '<p class="nwx-note pad">Chưa có ai trong danh sách.</p>');
    const usd = nano => (nano / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
    $('people-foot').textContent = `Hôm nay bot WeChat đã tốn ${usd(people.tien_nano_usd)} USD. Trần mỗi ngày là ${usd(people.tran_nano_usd)} USD, chung cho mọi người; chạm trần thì bot nghỉ tới ngày mai.`;
    $('people-foot').hidden = false;
  }
  const takePeople = state => { people = state; draw(); };
  async function loadPeople() {
    if (!isAdmin) return;
    try {
      takePeople(await Net.fetchJson(PEOPLE, { what: 'danh sách người dùng', timeoutMs: 15000 }));
    } catch (error) {
      if (!people) paint('people', `<p class="nwx-note pad">${esc(Net.messageOf(error))}</p>`);
    }
  }
  async function setAllowed(login, on) {
    const state = await send(PEOPLE, { ai: login, bat: on }, 'thay đổi');
    asking = null;
    if (!state) { draw(); again(); return; }
    takePeople(state);
    await poll();   // quản lý bật, tắt chính mình thì thẻ trên đổi theo
  }

  $('mine').addEventListener('click', event => {
    const target = event.target.closest('button[data-act]');
    if (target && !busy) act(target.dataset.act);
  });
  $('people').addEventListener('click', event => {
    const target = event.target.closest('button[data-act]');
    if (!target || busy) return;
    const { act: name, ai } = target.dataset;
    const row = people.nguoi.find(item => item.login === ai);
    if (name === 'tat') setAllowed(ai, false);
    else if (name === 'gat' && !(row.duoc && row.noi)) setAllowed(ai, !row.duoc);
    else { asking = name === 'gat' ? ai : null; draw(); }
  });
  $('copy-link').addEventListener('click', async event => {
    const { target } = event;
    let text = 'Đã chép link';
    try { await navigator.clipboard.writeText(`${location.origin}/noi-wechat.html`); } catch { text = 'Không chép được'; }
    target.textContent = text;
    $('say').textContent = text;
    setTimeout(() => { target.textContent = 'Chép link trang này'; }, 2500);
  });

  const load = () => { poll(); loadPeople(); };
  $('people-card').hidden = !isAdmin;
  load();
})();
