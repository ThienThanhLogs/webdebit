/* Cột Bot WeChat của trang Người dùng (WECHAT-BOT-01 mục 10, specs/noi-wechat.md): quản lý gạt bật, tắt bot WeChat cho từng người và
 * thấy ai đã nối. Đọc, ghi GET/POST /api/v7/admin/noi-wechat, riêng với danh sách người dùng: bot không chạy thì cột ghi "—", phần còn
 * lại của trang vẫn dùng được. `nguoi-dung-ui.js` vẽ dòng và gọi `cell`, `ask`; ở đây chỉ vẽ lại ô của mình, không đụng ô đang sửa. */
(() => {
  'use strict';
  const { esc } = CongNoFormat;
  const API = '/api/v7/admin/noi-wechat';
  const $ = id => document.getElementById(id);
  let page = null, state = null, failed = '', asking = null, busy = false;

  const rowOf = login => state.nguoi.find(item => item.login === login) ?? { login, duoc: false, co_dinh: false, noi: null, boi: null, luc: null };

  // Tình trạng một người → [màu dấu tròn, chữ, chú thích khi rê chuột].
  function status(row) {
    const link = row.noi;
    if (link?.het_phien) return ['bad', 'Cần quét lại', 'WeChat đã ngắt bot, người này phải quét mã mới'];
    if (link && link.tt !== 'online') return ['warn', link.tt === 'connecting' ? 'Đang kết nối…' : 'Mất kết nối', 'Máy chủ đang tự nối lại'];
    if (link) return link.tin_cuoi ? ['ok', `Đã nối · ${page.time(link.tin_cuoi)}`, 'Đã nối, giờ của tin gần nhất'] : ['ok', 'Đã nối, chưa nhắn', 'Người này chưa nhắn cho bot câu nào'];
    return ['', row.duoc ? 'Chờ nối' : '', row.duoc && row.boi ? `${page.short(row.boi)} bật lúc ${page.time(row.luc)}` : ''];
  }
  function inner(login, name) {
    const label = '<span class="lbl">Bot WeChat: </span>';
    if (!state) return failed ? `${label}<span title="${esc(failed)}">—</span>` : '';
    const row = rowOf(login), [dot, text, title] = status(row);
    // Người khai trong cấu hình máy chủ: gạt mờ, không có lệnh; không dùng `disabled` vì trang bật tắt nó theo lúc bận.
    const act = row.co_dinh ? 'aria-disabled="true" title="Thêm trong cấu hình máy chủ, không đổi trên web"' : `data-wx-act="gat" data-ai="${esc(login)}"`;
    return `${label}<button type="button" class="nd-gat" role="switch" aria-checked="${row.duoc}" aria-label="${esc(name)} được dùng bot WeChat" ${act}><i aria-hidden="true"></i></button>`
      + `<span class="nd-wx-st"${title ? ` title="${esc(title)}"` : ''}>${dot ? `<span class="nd-dot ${dot}" aria-hidden="true"></span>` : ''}${esc(text)}</span>`;
  }
  const cell = (login, name) => `<div class="nd-wx" data-wx="${esc(login)}" data-name="${esc(name)}">${inner(login, name)}</div>`;
  // Tắt người đang nối là gỡ luôn WeChat của họ, nên hỏi tại dòng (DESIGN.md, mẫu 2). Không thì null, trang vẽ dòng như thường.
  const ask = (login, name) => (asking !== login ? null
    : `<div class="nd-grid nd-row hoi" data-login="${esc(login)}" role="group" aria-label="Tắt bot WeChat của ${esc(name)}">`
      + `<span class="ask">Tắt bot WeChat của ${esc(name)}? Bot thôi trả lời họ ngay, muốn dùng lại phải quét mã mới.</span>`
      + `<div class="nd-acts"><button type="button" class="nd-btn" data-wx-act="thoi" data-ai="${esc(login)}">Thôi</button>`
      + `<button type="button" class="nd-btn danger" data-wx-act="tat" data-ai="${esc(login)}">Tắt</button></div></div>`);

  // Người không còn vào được web mà bot còn giữ: hiện để tắt được.
  function drawLeft() {
    $('wx-left').innerHTML = (state?.nguoi ?? []).filter(row => !row.vao_web).map(({ login }) => ask(login, page.short(login))
      ?? `<div class="nd-grid nd-row" data-login="${esc(login)}"><div class="nd-who"><span class="nd-av" aria-hidden="true">${esc(page.short(login).charAt(0).toUpperCase())}</span>`
        + `<div class="text"><div class="name">${esc(page.short(login))}</div><div class="sub">${esc(login)} · không còn vào được web</div></div></div>`
        + `<div class="nd-seen"></div>${cell(login, page.short(login))}</div>`).join('');
  }
  function drawFoot() {
    const usd = nano => (nano / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
    $('wx-foot').firstElementChild.textContent = state
      ? `Bot WeChat hôm nay tốn ${usd(state.tien_nano_usd)} USD. Trần mỗi ngày ${usd(state.tran_nano_usd)} USD, chung mọi người.` : failed;
    $('wx-link').hidden = !state;
    $('wx-foot').hidden = !state && !failed;
  }
  function paint() {
    const here = document.activeElement?.closest?.('[data-wx-act="gat"]')?.dataset.ai;
    document.querySelectorAll('#users .nd-wx').forEach(box => { box.innerHTML = inner(box.dataset.wx, box.dataset.name); });
    drawLeft();
    drawFoot();
    if (here) focus('gat', here);
  }
  const focus = (act, login) => document.querySelector(`[data-wx-act="${act}"][data-ai="${CSS.escape(login)}"]`)?.focus();
  const show = () => { page.redraw(); paint(); };   // vào hay ra câu hỏi: cả dòng đổi

  async function load() {
    try {
      const body = await CongNoNet.fetchJson(API, { what: 'tình trạng bot WeChat', timeoutMs: 15000 });
      if (!Array.isArray(body?.nguoi)) throw Error('Không đọc được tình trạng bot WeChat.');
      [state, failed] = [body, ''];
    } catch (error) {
      [state, failed] = [null, CongNoNet.messageOf(error)];
    }
    paint();
  }

  async function allow(login, name, on) {
    busy = true;
    try {
      state = await CongNoNet.postJson(API, { ai: login, bat: on }, { what: 'thay đổi', timeoutMs: 15000 });
      page.fail('');
      page.flash(on ? `Đã bật bot WeChat cho ${name}.` : `Đã tắt bot WeChat của ${name}.`);
    } catch (error) {
      page.fail(CongNoNet.messageOf(error));
    }
    busy = false;
    if (asking) { asking = null; show(); focus('gat', login); } else paint();
  }

  function click(event) {
    const button = event.target.closest('button[data-wx-act]');
    if (!button || busy) return;
    const { wxAct: act, ai: login } = button.dataset;
    const row = rowOf(login), name = page.name(login);
    if (act === 'thoi') { asking = null; show(); focus('gat', login); }
    else if (act === 'gat' && row.duoc && row.noi) { asking = login; show(); focus('thoi', login); }   // Enter hai lần không tắt nhầm
    else allow(login, name, act === 'gat' && !row.duoc);
  }
  function key(event) {
    if (event.key !== 'Escape' || !asking) return;
    const login = asking;
    asking = null;
    show();
    focus('gat', login);
  }

  // `page`: time(ms) giờ ngắn, short(login), name(login) tên gọi, redraw() vẽ lại các dòng, flash(câu), fail(câu).
  function start(options) {
    page = options;
    for (const id of ['users', 'wx-left']) { $(id).addEventListener('click', click); $(id).addEventListener('keydown', key); }
    $('wx-link').addEventListener('click', async () => {
      let done = 'Đã chép link. Gửi cho người cần nối, họ mở trên máy tính.';
      try { await navigator.clipboard.writeText(`${location.origin}/noi-wechat.html`); } catch { done = 'Không chép được link.'; }
      page.flash(done);
    });
  }
  globalThis.NguoiDungWechat = { start, load, cell, ask };
})();
