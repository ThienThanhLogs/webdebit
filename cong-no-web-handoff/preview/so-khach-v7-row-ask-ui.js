/* Sổ khách V7 bản live — hộp hỏi giữa màn trước khi xóa/hủy dòng (NUT-XOA-DONG-02, specs/v7-xoa-dong-c.md): tên việc, các dòng,
 * và số nợ tháng trước → sau do máy chủ tính thử (api.previewDelete: chạy đúng lệnh xóa/hủy rồi hoàn tác, không ghi gì). Nút đỏ
 * chỉ bấm được khi đã có số tính thử; lỗi của lệnh thật (sổ vừa đổi, dòng không còn) hiện ngay trong hộp. Trang không
 * tự cộng trừ (ARCH-03). Hộp nằm ngoài #app nên sổ vẽ lại không làm mất hộp; cong-no-modal.js chặn phần còn lại của trang.
 * Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).ask = ctx => {
  'use strict';
  const { root, model, api, escape, fmt, dateText, monthKey, monthLabel, showNotice, submit } = ctx;
  let state = null;   // hộp đang mở: { keys | pid, infos, title, yes, preview, error, retry, saving, back, next, resolve }
  let layer = null;
  const attr = value => (typeof CSS !== 'undefined' ? CSS.escape(value) : String(value));
  const splitKey = key => { const at = String(key).indexOf(':'); return [key.slice(0, at), key.slice(at + 1)]; };
  const money = value => (value == null ? CongNoFormat.BLANK : `${fmt(value)} đ`);   // fmt: ô tiền chung, số âm "−"
  const day = value => (value ? dateText(value) : '');

  // Một dòng của bản GET đang vẽ: tên, ngày (chữ để hiện), số tiền. Không tính gì; null khi dòng không còn.
  function rowInfo(key) {
    const [kind, id] = splitKey(key);
    const data = ctx.snapshot ?? {};
    const find = list => (list ?? []).find(row => String(kind === 'receipt' ? row.pid : row.id) === id);
    if (kind === 'trip') {
      const row = find(data.trips);
      if (!row) return null;
      const counted = row.status === 'confirmed';
      return { key, kind, what: `Chuyến ${row.container || 'phí lẻ'}`, day: day(row.event_date), amount: counted ? row.amount_vnd : null,
        note: !counted ? 'chưa tính vào nợ' : row.amount_vnd == null ? 'chưa có giá' : '' };
    }
    if (kind === 'legacy') {
      const row = find(data.legacy_rows);
      if (!row) return null;
      if (row.kind === 'receipt') {
        const shown = row.display ?? {}, paidOn = row.current?.event_date ?? shown.date;   // ngày đã sửa trên web đứng trước
        return { key, kind, paid: true, what: 'Khoản thu sổ gốc', amount: row.source_total_vnd, note: '',
          day: paidOn ? dateText(paidOn) : (window.CongNoFormat?.sheetDate(shown.raw_date).day || '') };
      }
      const cur = row.current ?? {};
      return { key, kind, what: `Dòng sổ gốc ${cur.container || 'phí lẻ'}`, day: day(cur.event_date),
        amount: model.legacyShown(cur.counted_vnd, row) ?? null, note: '' };
    }
    if (kind === 'adjustment') {
      const row = find(data.adjustments);
      return row ? { key, kind, what: `Điều chỉnh cả tháng${row.note ? ` · ${row.note}` : ''}`, day: '', amount: row.amount_vnd, note: '' } : null;
    }
    if (kind === 'receipt') {
      const row = find(data.receipts);
      return row ? { key, kind, what: `Phiếu ${row.pid}${row.method ? ` · ${CongNoFormat.methodLabel(row.method)}` : ''}`, day: day(row.date), amount: row.amount_vnd, note: '' } : null;
    }
    return null;
  }

  // ---- Vẽ hộp ----
  const itemHtml = info => `<li><span>${escape(info.what)}${info.day ? ` · ${escape(info.day)}` : ''}</span>`
    + `<b>${info.note ? escape(info.note) : escape(money(info.amount))}</b></li>`;
  const change = (label, before, after, always = false) => (!always && String(before) === String(after) ? ''
    : `<div><dt>${label}</dt><dd>${escape(money(before))} → <b>${escape(money(after))}</b></dd></div>`);
  // Tên các số như ở khối số nợ của tháng (so-khach-v7-month-ui.js). Tháng có Phát sinh hoặc Đã thu đổi: ghi từng số; các tháng sau chỉ đổi số nợ chuyển sang, gom một câu và Tổng còn nợ.
  // Xóa/hủy dòng cuối của một tháng thì tháng đó thôi có trong sổ: máy chủ trả số "sau" là null. Phát sinh, Đã thu của tháng
  // không còn là 0; Nợ cuối tháng không còn, thay bằng câu nói tháng thôi hiện (không in "–" như thiếu số).
  const zero = value => value ?? '0';
  function afterHtml(preview) {
    const months = (preview.months ?? []).map(row => ({ ...row, gone: row.end_after == null,
      charges_before: zero(row.charges_before), charges_after: zero(row.charges_after),
      received_before: zero(row.received_before), received_after: zero(row.received_after) }));
    const moved = months.filter(row => String(row.charges_before) !== String(row.charges_after)
      || String(row.received_before) !== String(row.received_after) || row.gone);
    const shown = moved.length ? moved : months.slice(0, 1);
    if (!shown.length) return '<p class="row-ask-same">Số nợ không đổi: dòng này chưa tính vào nợ.</p>';
    const last = monthKey(shown.at(-1).month);
    const later = months.some(row => monthKey(row.month) > last);
    return shown.map(row => `<div class="row-ask-month"><h4>Tháng ${escape(monthLabel(monthKey(row.month)))}</h4><dl>`
      + change('Phát sinh', row.charges_before, row.charges_after) + change('Đã thu', row.received_before, row.received_after)
      + (row.gone ? '' : change('Nợ cuối tháng', row.end_before, row.end_after, true)) + '</dl>'
      + (row.gone ? '<p class="row-ask-gone">Tháng này không còn dòng nào nên thôi hiện trong sổ.</p>' : '') + '</div>').join('')
      + (later ? `<p class="row-ask-later">Tháng sau trở đi tính lại từ số mới. Tổng còn nợ <span class="row-ask-num">`
        + `${escape(money(preview.total_before))}</span> → <b class="row-ask-num">${escape(money(preview.total_after))}</b>.</p>` : '');
  }
  // Khung hộp vẽ một lần lúc mở; số tính thử, lỗi và nút đỏ cập nhật tại chỗ (update) để ô lý do đang gõ không bị vẽ đè.
  function paint() {
    const s = state;
    const reason = s.pid ? `<label class="row-ask-reason">Lý do hủy (bắt buộc)<input class="row-ask-reason-input" maxlength="500" `
      + `autocomplete="off" aria-required="true" placeholder="Ví dụ: ghi trùng, sai số tiền" value="${escape(s.reason)}"></label>`
      + '<p class="row-ask-reason-error" role="alert"></p>' : '';
    layer.innerHTML = `<div class="row-ask" role="dialog" aria-modal="true" aria-labelledby="row-ask-title">`
      + `<h2 id="row-ask-title">${escape(s.title)}</h2><ul class="row-ask-list">${s.infos.map(itemHtml).join('')}</ul>${reason}`
      + `<section class="row-ask-after" aria-live="polite"><h3>${s.pid ? 'Sau khi hủy' : 'Sau khi xóa'}</h3><div class="row-ask-numbers"></div></section>`
      + `<p class="row-ask-note">${escape(s.note)}</p>`
      + '<div class="row-ask-actions"><button type="button" class="row-ask-no">Thôi</button><button type="button" class="row-ask-yes" disabled></button></div></div>';
    update();
  }
  function update() {
    const s = state;
    const retryFocused = document.activeElement?.matches?.('.row-ask-retry');
    layer.querySelector('.row-ask-list').innerHTML = s.infos.map(itemHtml).join('');
    layer.querySelector('.row-ask-numbers').innerHTML = s.error ? `<p class="row-ask-error" role="alert">${escape(s.error)}</p>`
      + (s.retry ? '<button type="button" class="row-ask-retry">Tính lại</button>' : '')
      : s.preview ? afterHtml(s.preview) : `<p class="row-ask-wait">Đang tính số nợ sau khi ${s.pid ? 'hủy' : 'xóa'}…</p>`;
    const yes = layer.querySelector('.row-ask-yes');
    yes.disabled = !s.preview || Boolean(s.error) || s.saving;
    yes.textContent = s.saving ? 'Đang ghi…' : s.yes;
    const reasonError = layer.querySelector('.row-ask-reason-error');
    if (reasonError) reasonError.textContent = s.reasonError;
    // Nút Tính lại vừa bấm bị thay: tiêu điểm về Thôi, không rơi về trang.
    if (retryFocused) (layer.querySelector('.row-ask-retry') ?? layer.querySelector('.row-ask-no')).focus();
  }

  // ---- Tính thử ----
  const payload = s => (s.pid ? [{ kind: 'receipt', pid: s.pid }]
    : s.keys.map(key => { const [kind, id] = splitKey(key); return { kind, id: Number(id) }; }));
  // Sổ vừa đổi (người khác ghi, lệnh ghi nền vừa xong): đọc lại sổ rồi tính lại một lần, không bắt người dùng bấm.
  async function runPreview(again = true) {
    const s = state;
    Object.assign(s, { preview: null, error: '', retry: false });
    update();
    try {
      const preview = await api.previewDelete(payload(s));
      if (state !== s) return;
      s.preview = preview;
    } catch (error) {
      if (state !== s) return;
      if (error?.code === 'STALE_LEDGER' && again) {
        try { await api.read(); } catch { /* tính lại vẫn báo sổ đổi, có nút Tính lại */ }
        if (state !== s) return;
        const infos = (s.pid ? [`receipt:${s.pid}`] : s.keys).map(rowInfo);
        if (infos.some(info => !info)) {
          Object.assign(s, { error: 'Sổ vừa thay đổi và có dòng không còn trong sổ. Đóng hộp rồi xem lại.', retry: false });
          update();
          return;
        }
        s.infos = infos;
        runPreview(false);
        return;
      }
      const offline = error?.code === 'NETWORK' || error?.code === 'BAD_BODY';
      s.error = offline ? `Chưa tính được số nợ sau khi ${s.pid ? 'hủy' : 'xóa'}: mất kết nối tới máy chủ. Kiểm tra mạng rồi bấm Tính lại.`
        : error?.code === 'STALE_LEDGER' ? 'Sổ vừa thay đổi. Bấm Tính lại để tính theo sổ mới.'
          : CongNoNet.messageOf(error, 'Máy chủ không cho xóa dòng này.');
      s.retry = offline || error?.code === 'STALE_LEDGER';
    }
    update();
  }

  // ---- Mở, trả lời, đóng ----
  // what: { rows: ["trip:12", …] } hoặc { receipt: pid, reason }. how.back: khóa dòng (nút ⋯ của dòng đó) hoặc bộ chọn để trả
  // tiêu điểm khi đóng. Trả Promise true khi đã xóa/hủy.
  function askRows(what, how = {}) {
    if (state) return Promise.resolve(false);
    if (typeof document.createElement !== 'function') return Promise.resolve(false);
    const pid = what.receipt ?? null;
    const keys = pid ? [] : [...new Set(what.rows ?? [])];
    const infos = (pid ? [`receipt:${pid}`] : keys).map(rowInfo).filter(Boolean);
    if (!infos.length) { showNotice('Dòng này không còn trong sổ. Sổ vừa thay đổi?'); return Promise.resolve(false); }
    const one = keys.length === 1 ? infos[0] : null;
    const yes = pid ? 'Hủy phiếu' : keys.length > 1 ? `Xóa ${keys.length} dòng`
      : one.kind === 'trip' ? 'Xóa chuyến' : one.kind === 'adjustment' ? 'Xóa điều chỉnh' : one.paid ? 'Xóa khoản thu' : 'Xóa dòng';
    const note = pid ? 'Số tiền phiếu không sửa được. Ghi sai thì hủy phiếu này rồi ghi phiếu mới. Lịch sử ghi lại người hủy và lý do.'
      : keys.some(key => key.startsWith('legacy:'))
        ? 'Số dư đầu không đổi; phần chênh ghi ở dòng điều chỉnh sổ gốc của tháng. Lịch sử ghi lại người xóa.'
        : 'Lịch sử ghi lại người xóa và số trước khi xóa.';
    // Xóa xong dòng mất: tiêu điểm sang ⋯ của dòng kế (hoặc dòng trên) trong cùng bảng.
    const button = how.back && !how.back.startsWith('.') ? root.querySelector(`.row-more[data-more="${attr(how.back)}"]`) : null;
    const near = [button?.closest('tr')?.nextElementSibling, button?.closest('tr')?.previousElementSibling]
      .map(row => row?.querySelector?.('.row-more')?.dataset.more).find(Boolean) ?? null;
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'row-ask-layer';
      document.body.append(layer);
      layer.addEventListener('click', onClick);
      layer.addEventListener('keydown', onKey);
    }
    layer.hidden = false;
    return new Promise(resolve => {
      state = { keys, pid, infos, yes, note, title: pid ? `Hủy phiếu ${pid}?` : `${yes}?`, preview: null, error: '', retry: false,
        saving: false, reason: what.reason ?? '', reasonError: '', back: how.back ?? null, near, resolve };
      paint();
      // "Thôi" đứng trước và nhận tiêu điểm; hủy phiếu thì đứng ở ô lý do. Đặt sau một nhịp để phím vừa bấm không bấm luôn nút.
      setTimeout(() => {
        const input = layer.querySelector('.row-ask-reason-input');
        if (input) { input.focus(); input.select(); } else layer.querySelector('.row-ask-no')?.focus();
      }, 0);
      runPreview();
    });
  }
  function close(done, how) {
    const s = state;
    if (!s) return;
    window.CongNoGhiCauBao?.report('ask', `${s.title} → ${how}`);
    state = null;
    layer.hidden = true;
    layer.innerHTML = '';
    const target = done && s.near ? s.near : s.back;
    const spot = !target ? null : target.startsWith('.') ? root.querySelector(target) : root.querySelector(`.row-more[data-more="${attr(target)}"]`);
    (spot ?? root.querySelector('.row-more') ?? root.querySelector('.book-head h1, .book-head button'))?.focus();
    s.resolve(done);
  }
  async function confirm(how) {
    const s = state;
    if (!s.preview || s.error || s.saving) return;
    if (s.pid) {
      s.reason = layer.querySelector('.row-ask-reason-input')?.value.trim() ?? '';
      s.reasonError = s.reason ? '' : 'Cần nhập lý do hủy.';
      if (!s.reason) { update(); layer.querySelector('.row-ask-reason-input')?.focus(); return; }
    }
    // NHAP-NHANH-01: xóa dòng thì dòng mất ngay, lệnh đi hàng đợi ghi nền (api.quick) như sửa ô; lệnh bị từ chối (hiếm, vì vừa
    // tính thử bằng đúng lệnh đó) thì sổ đọc lại, dòng về và băng đầu sổ báo. Hủy phiếu không đi hàng đợi: chờ máy chủ, lỗi hiện
    // trong hộp.
    if (!s.pid) {
      const fields = { rows: payload(s) };
      const what = s.keys.length > 1 ? `${s.keys.length} dòng` : s.infos[0].what.replace(/^\S/, ch => ch.toLowerCase());
      try { api.quick('rowsDelete', fields, { patch: data => model.patchLedger(data, 'rowsDelete', fields), label: `lệnh xóa ${what}` }); }
      catch (error) { Object.assign(s, { error: error.message, retry: false }); update(); return; }
      // Bản vá vẽ cả sổ khi rảnh; dòng đã xóa thì bỏ khỏi bảng ngay (như NHAP-NHANH-01 làm với xóa chuyến), bỏ tích của nó.
      for (const key of s.keys) root.querySelector(`:is(.row-more[data-more="${attr(key)}"], .row-pick[data-row-target="${attr(key)}"])`)?.closest('tr')?.remove();
      close(true, `${s.yes} (${how})`);
      ctx.rowActAfterRender?.();
      return;
    }
    s.saving = true;
    update();
    const result = await submit('receiptVoid', { pid: s.pid, reason: s.reason });
    const outcome = api.lastOutcome();
    if (state !== s) return;
    if (outcome?.status === 'saved') {
      close(true, `${s.yes} (${how})`);
      showNotice(`Đã hủy phiếu ${s.pid}. Lịch sử đã ghi lại.`);
      return;
    }
    s.saving = false;
    // Sổ vừa đổi: api đã đọc lại sổ; tính thử lại theo bản mới để người dùng xem số rồi bấm lại.
    if (outcome?.status === 'stale') { runPreview(false); return; }
    s.error = result?.message || outcome?.result?.message
      || (outcome?.status === 'unknown' ? 'Chưa rõ đã ghi chưa. Đóng hộp rồi bấm Thử lại ở đầu sổ.' : 'Chưa ghi được. Thử lại.');
    s.retry = false;
    update();
  }
  function onClick(event) {
    if (!state) return;
    const by = event.detail === 0 ? 'phím' : 'chuột';
    // Hộp hỏi (CHUAN-GIAO-DIEN-01): bấm ra nền không làm gì; trả lời bằng Thôi, Esc hay nút làm việc.
    if (event.target === layer) return;
    if (event.target.closest('.row-ask-no')) { if (!state.saving) close(false, `Thôi (${by})`); return; }
    if (event.target.closest('.row-ask-retry')) { runPreview(); return; }
    if (event.target.closest('.row-ask-yes')) confirm(by);
  }
  function onKey(event) {
    if (!state) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (!state.saving) close(false, 'Thôi (Esc)'); return; }
    if (event.key === 'Enter' && event.target.matches('.row-ask-reason-input')) { event.preventDefault(); confirm('phím'); }
    // Hộp modal: Tab / Shift+Tab đi vòng trong hộp, không lọt ra sổ phía sau.
    if (event.key === 'Tab') {
      const items = [...layer.querySelectorAll('input, button:not(:disabled)')];
      const edge = event.shiftKey ? items[0] : items.at(-1);
      if (items.length && document.activeElement === edge) { event.preventDefault(); (event.shiftKey ? items.at(-1) : items[0]).focus(); }
    }
  }

  // Hộp đang mở: tạm dừng tự tải lại sổ (số tính thử theo phiên bản sổ lúc mở).
  ctx.busyChecks.push(() => Boolean(state));
  Object.assign(ctx, { askRows, rowInfo });
};
