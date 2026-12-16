(() => {
  'use strict';
  // Trang Bot Zalo, tab "Cần xem" (ZALO-BOT-01, specs/bot-zalo-trang.md), chỉ quản lý: câu bot trả lời hỏng hoặc không chắc 14
  // ngày gần đây ở Zalo, WeChat và trang Hỏi đáp (câu web chỉ của người đang xem). Bộ não tính lại mỗi lần đọc; trang chỉ xem.
  const { esc } = CongNoFormat;
  const $ = id => document.getElementById(id);
  const URL_HONG = '/api/v7/bot-zalo/cau-hong', POLL_MS = 60000, time = window.BotZaloTime;
  const GATE = { zalo: 'Zalo', wechat: 'WeChat', web: 'Hỏi đáp' }, KIND = { nhom: 'nhóm', rieng: 'chat riêng', web: 'trang web' };
  const WHY = { bao_sai: 'Người hỏi báo sai', chua_chac: 'Bot báo chưa chắc số', loi: 'Bot lỗi hoặc quá lâu', che: 'Người hỏi chê',
    nhan_sai: 'Bot nhận đã trả lời sai', chiu: 'Bot chưa tra được hoặc kể thiếu', hoi_lai: 'Phải hỏi lại' };
  let data = null, openId = null, active = false, loading = false, shown = '';

  const gate = row => `${GATE[row.cong]} ${KIND[row.loai]}`;
  const line = row => `<button type="button" class="bz-conv bz-bad" data-id="${esc(row.id)}"${row.id === openId ? ' aria-current="true"' : ''}>`
    + `<span class="nm">${esc(row.hoi || '(không có chữ)')}</span><span class="last">${esc(row.xong ? time.short(row.luc) : time.hm(row.luc))}</span>`
    + `<span class="sub">${esc(GATE[row.cong])} · ${esc(row.xong ? `Đã xử lý ${row.xong.ghi_chu || ''}`.trim() : WHY[row.ly_do[0]])}</span></button>`;

  function drawList() {
    const waiting = data.cau.filter(row => !row.xong), done = data.cau.filter(row => row.xong);
    $('b-count').textContent = data.so_chua ? String(data.so_chua) : '';
    let day = '';
    const html = waiting.map(row => {
      const name = time.day(row.luc), head = name === day ? '' : `<h3 class="bz-day">${esc(name)}</h3>`;
      day = name;
      return head + line(row);
    }).join('') || '<p class="empty">Không có câu nào cần xem trong 14 ngày qua.</p>';
    $('bad').innerHTML = html + (done.length ? `<h3 class="bz-day">Đã xử lý</h3>${done.map(line).join('')}` : '');
    $('b-note').textContent = `${waiting.length < data.so_chua ? `Hiện ${waiting.length} câu mới nhất trong ${data.so_chua} câu. ` : ''}`
      + '14 ngày gần đây; câu trên trang Hỏi đáp chỉ có của bạn. Câu sai mà không ai chê thì không gom được.';
  }

  const bubble = (who, at, text, own) => `<div class="bz-msg${own ? ' own' : ''}"><div class="meta"><span class="who">${esc(who)}</span>`
    + `${at == null ? '' : `<time>${esc(time.full(at))}</time>`}</div><div class="body">${esc(text)}</div></div>`;

  function drawDetail() {
    const row = data.cau.find(item => item.id === openId);
    $('b-title').textContent = row ? row.ly_do.map(code => WHY[code]).join(' · ') : 'Chọn một câu';
    $('b-sub').textContent = row ? gate(row) : '';
    const asker = row?.ai || 'Người hỏi';
    $('b-body').innerHTML = !row ? '<p class="empty">Chọn một câu bên trái để xem bot đã trả lời gì.</p>'
      : bubble(asker, row.luc, row.hoi || '(không có chữ)') + bubble('Bot trả lời', null, row.dap || '(không còn chữ trả lời)', true)
        + (row.sau ? bubble('Tin ngay sau đó', null, row.sau) : '')
        + (row.xong ? `<p class="day">Đã xử lý ${esc(time.full(row.xong.luc))}${row.xong.ghi_chu ? ` · ${esc(row.xong.ghi_chu)}` : ''}</p>` : '');
  }

  async function load() {
    if (loading) return;
    loading = true;
    try {
      data = await CongNoNet.fetchJson(URL_HONG, { what: 'câu cần xem', timeoutMs: 20000 });
      const key = JSON.stringify(data.cau);
      if (key !== shown) { shown = key; drawList(); drawDetail(); }
    } catch (error) {
      if (!data) $('bad').innerHTML = `<p class="empty">${esc(CongNoNet.messageOf(error, 'Chưa đọc được danh sách. Bấm lại tab sau ít phút.'))}</p>`;
    } finally {
      loading = false;
    }
  }

  window.BotZaloTab.on('hong', shownNow => { active = shownNow; if (shownNow) load(); });
  $('bad').addEventListener('click', event => {
    const item = event.target.closest('.bz-conv');
    if (!item) return;
    openId = item.dataset.id;
    $('chat').classList.add('show-group');
    drawList();
    drawDetail();
    $('b-body').scrollTop = 0;
  });
  $('b-back').addEventListener('click', () => $('chat').classList.remove('show-group'));
  setInterval(() => { if (active && document.visibilityState === 'visible') load(); }, POLL_MS);
  load();   // số câu trên nhãn tab có ngay khi mở trang
})();
