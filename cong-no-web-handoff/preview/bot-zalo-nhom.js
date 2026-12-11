(() => {
  'use strict';
  // Trang Bot Zalo, tab "Nhóm Zalo" (ZALO-BOT-01 "Chọn nhóm trên trang", specs/bot-zalo-trang.md), chỉ quản lý: mọi nhóm nick Zalo
  // của bot đang ở, bật/tắt bot từng nhóm. Bật thì ai trong nhóm cũng hỏi được công nợ với quyền quản lý, nên phải gõ đúng tên nhóm;
  // tắt bấm một lần. Danh sách đọc lại mỗi 30 giây khi tab đang mở; bộ não hỏi lại Zalo khi danh sách cũ hơn 5 phút.
  const { esc } = CongNoFormat;
  const $ = id => document.getElementById(id);
  const URL_NHOM = '/api/v7/bot-zalo/nhom', POLL_MS = 30000;
  const when = ms => window.BotZaloTime.full(ms);
  let data = null, openId = null, shownKey = '', typed = '', active = false, loading = false, saving = false;

  // So khớp tìm kiếm không phân biệt dấu, hoa thường: "kho" tìm được "Kho Bình Dương".
  const fold = text => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();
  const initial = name => name.replace(/^[^\p{L}\p{N}]+/u, '').charAt(0).toUpperCase() || '?';
  const current = () => data?.nhom.find(row => row.id === openId) ?? null;

  function sub(row) {
    return [row.thanh_vien != null && `${row.thanh_vien} thành viên`, row.co_dinh && 'bật trong cấu hình',
      row.roi_nhom && 'nick đã rời nhóm'].filter(Boolean).join(' · ') || 'Nhóm';
  }

  function drawList() {
    const rows = data.nhom, filter = fold($('g-filter').value.trim());
    const shown = filter ? rows.filter(row => fold(row.ten).includes(filter)) : rows;
    $('g-count').textContent = rows.length ? String(rows.length) : '';
    $('groups').innerHTML = shown.length ? shown.map(row => `<button type="button" class="bz-conv" data-id="${esc(row.id)}"`
      + `${row.id === openId ? ' aria-current="true"' : ''}><span class="ava" aria-hidden="true">${esc(initial(row.ten))}</span>`
      + `<span class="nm">${esc(row.ten)}</span><span class="last">${row.bat ? '<span class="bz-pill">Bot bật</span>' : ''}</span>`
      + `<span class="sub">${esc(sub(row))}</span></button>`).join('')
      : `<p class="empty">${rows.length ? 'Không có nhóm nào khớp chữ đang tìm.'
        : data.lay_luc == null ? 'Chưa lấy được danh sách nhóm từ Zalo. Kênh Zalo phải đang chạy.' : 'Nick Zalo của bot chưa ở nhóm nào.'}</p>`;
    const on = rows.filter(row => row.bat).length;
    $('g-note').textContent = `Bot đang trả lời ${on} nhóm.${data.lay_luc != null ? ` Danh sách lấy từ Zalo lúc ${when(data.lay_luc)}.` : ''}`;
  }

  function history() {
    const rows = data.lich_su;
    return '<h3>Lịch sử bật/tắt</h3>' + (rows.length
      ? `<ul class="bz-hist">${rows.map(row => `<li><time>${esc(when(row.luc))}</time> · ${esc(row.ai)} ${row.bat ? 'bật' : 'tắt'} bot cho `
        + `<b>${esc(row.ten)}</b></li>`).join('')}</ul>`
      : '<p class="empty">Chưa ai bật hay tắt bot cho nhóm nào trên trang.</p>');
  }

  function action(row) {
    if (row.co_dinh) return '<p class="hint">Nhóm này bật trong cấu hình máy chủ nên trang không tắt được. Muốn tắt thì nhắn người quản trị máy.</p>';
    if (row.bat) return '<p><button type="button" class="bz-btn" id="g-off">Tắt bot cho nhóm này</button></p>';
    if (row.roi_nhom || !row.co_ten) return '<p class="hint">Nick Zalo của bot không còn ở nhóm này, hoặc chưa đọc được tên nhóm, nên chưa bật được.</p>';
    return '<p class="bz-warn"><b>Ai trong nhóm này cũng hỏi được công nợ, tiền thu của mọi khách.</b> Bot trả lời với quyền quản lý. '
      + 'Chỉ bật cho nhóm nội bộ, không bật nhóm có khách.</p>'
      + `<form id="g-form" class="bz-gform" novalidate><label for="g-typed">Gõ đúng tên nhóm để xác nhận: <b>${esc(row.ten)}</b></label>`
      + '<div class="row"><input id="g-typed" type="text" maxlength="200" autocomplete="off" spellcheck="false">'
      + '<button type="submit" class="bz-btn primary" id="g-on" disabled>Bật bot cho nhóm này</button></div></form>';
  }

  // Vẽ lại chỉ khi nhóm đang chọn hay lịch sử đổi, để lần đọc lại 30 giây không xóa chữ đang gõ xác nhận.
  function drawDetail({ force = false } = {}) {
    const row = current(), key = JSON.stringify([row, data.lich_su, saving]);
    if (key === shownKey && !force) return;
    shownKey = key;
    $('g-title').textContent = row ? row.ten : 'Chọn một nhóm';
    $('g-sub').textContent = row ? sub(row) : '';
    if (!row) {
      $('g-body').innerHTML = `<p class="hint">Chọn một nhóm bên trái để bật hay tắt bot.</p>${history()}`;
      return;
    }
    const state = row.bat ? `<p class="bz-gstate ok">Bot đang trả lời nhóm này${row.bat_boi
      ? `<small>${esc(row.bat_boi)} bật lúc ${esc(when(row.bat_luc))}</small>` : ''}</p>` : '<p class="bz-gstate">Bot không trả lời nhóm này</p>';
    $('g-body').innerHTML = `${state}${action(row)}<p id="g-error" class="bz-send-error" role="alert" hidden></p>${history()}`;
    const input = $('g-typed');
    if (input) { input.value = typed; checkTyped(); }
    if (saving) $('g-body').querySelectorAll('button, input').forEach(item => { item.disabled = true; });
  }

  function checkTyped() {
    const row = current(), button = $('g-on');
    if (button && row) button.disabled = saving || $('g-typed').value.trim() !== row.ten;
  }

  function showError(text) {
    const box = $('g-error');
    if (box) { box.textContent = text; box.hidden = !text; }
  }

  async function load() {
    if (loading || saving) return;
    loading = true;
    try {
      data = await CongNoNet.fetchJson(URL_NHOM, { what: 'danh sách nhóm Zalo', timeoutMs: 20000 });
      drawList();
      drawDetail();
    } catch (error) {
      if (!data) $('groups').innerHTML = `<p class="empty">${esc(CongNoNet.messageOf(error, 'Không đọc được danh sách nhóm. Bấm lại tab sau ít phút.'))}</p>`;
    } finally {
      loading = false;
    }
  }

  async function toggle(on) {
    const row = current();
    if (!row || saving) return;
    saving = true;
    drawDetail();
    let failure = '';
    try {
      data = await CongNoNet.postJson(URL_NHOM, on ? { id: row.id, bat: true, ten: $('g-typed').value } : { id: row.id, bat: false },
        { what: 'lựa chọn bật/tắt bot', timeoutMs: 20000 });
      typed = '';
    } catch (error) {
      failure = error.code === 'NETWORK' ? 'Chưa rõ đã đổi chưa vì mất kết nối tới máy chủ. Đợi ít giây rồi mở lại tab Nhóm Zalo để xem.'
        : CongNoNet.messageOf(error, 'Chưa đổi được. Bấm lại.');
    } finally {
      saving = false;
      drawList();
      drawDetail({ force: true });
      showError(failure);
    }
  }

  function setMode(groups) {
    active = groups;
    $('chat').classList.toggle('mode-nhom', groups);
    $('chat').classList.remove('show-detail', 'show-group');
    $('tab-cuoc').setAttribute('aria-selected', String(!groups));
    $('tab-nhom').setAttribute('aria-selected', String(groups));
    if (groups) load();
  }

  $('tab-cuoc').addEventListener('click', () => setMode(false));
  $('tab-nhom').addEventListener('click', () => setMode(true));
  $('g-filter').addEventListener('input', () => { if (data) drawList(); });
  $('groups').addEventListener('click', event => {
    const item = event.target.closest('.bz-conv');
    if (!item || !data) return;
    if (item.dataset.id !== openId) typed = '';
    openId = item.dataset.id;
    $('chat').classList.add('show-group');
    drawList();
    drawDetail({ force: true });
  });
  $('g-back').addEventListener('click', () => $('chat').classList.remove('show-group'));
  $('g-body').addEventListener('input', event => {
    if (event.target.id === 'g-typed') { typed = event.target.value; checkTyped(); }
  });
  $('g-body').addEventListener('submit', event => { event.preventDefault(); if (!$('g-on').disabled) toggle(true); });
  $('g-body').addEventListener('click', event => { if (event.target.id === 'g-off') toggle(false); });
  setInterval(() => { if (active && document.visibilityState === 'visible') load(); }, POLL_MS);
})();
