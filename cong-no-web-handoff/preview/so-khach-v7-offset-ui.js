/* Sổ khách V7 bản live — Cấn trừ hai sổ (CT-2SO).
 * Tách từ so-khach-v7-ui.js (29/10/2026) để các PR ít đụng nhau; nạp trước so-khach-v7-ui.js,
 * dùng chung phạm vi của initLive qua ctx (hợp đồng: so-khach-v7-ctx.js). */
(window.SoKhachV7LiveParts ??= {}).offset = ctx => {
  'use strict';
  const { root, model, api, live, customerId, escape, spanOf, dateText, dateInput, referenceFields, showNotice } = ctx;
    // ---- Cấn trừ hai sổ (CT-2SO): server giữ số dư và chặn; trang chỉ chọn sổ, hiện số trước → sau và gửi lệnh ----
    const offsetState = { sources: [], selected: null, open: false, query: '', error: '', row: null };
    // CAN-TRU-NHAN-01: Cấn trừ chỉ là tên hình thức, ghi như phiếu thường. Ô chọn sổ nguồn chỉ hiện khi người dùng chọn "Cấn trừ từ
    // sổ khác…" trong menu Thao tác khác; khi đó hai sổ cùng ghi trong một lệnh.
    // SO-GON-04: ô chọn sổ nguồn nằm trong khung Ghi phiếu thu (so-khach-v7-entry-ui.js, ngoài #app), ngay dưới ô Hình thức;
    // `row` là phần nhập của khung. Trình nghe đặt ở document vì khung không nằm trong #app.
    const sourceRowHtml = '<div class="offset-source-row"><div class="offset-source-cell"></div></div>';
    const scope = () => offsetState.row ?? root;
    const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const ownName = () => live.customerName(customerId) ?? `#${customerId}`;
    const validDate = value => /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
    // Câu báo cũ xóa lúc bắt đầu đọc, không xóa khi đọc xong: người dùng bấm Enter trong lúc chờ thì câu "Chọn sổ…" phải còn.
    async function refreshSources() {
      offsetState.error = '';
      try {
        offsetState.sources = model.parseOffsetSources(await api.loadOffsetSources()).sort((a, b) => a.label.localeCompare(b.label, 'vi'));
      } catch { offsetState.sources = []; offsetState.error = 'Không đọc được danh sách sổ đang dư tiền.'; }
      if (offsetState.selected) {
        offsetState.selected = offsetState.sources.find(item => item.customerId === offsetState.selected.customerId) ?? null;
        if (!offsetState.selected) offsetState.error = 'Sổ đã chọn không còn dư tiền, chọn lại.';
      }
    }
    function renderOptions() {
      const holder = scope().querySelector('.offset-options');
      if (!holder) return;
      const found = model.filterOffsetSources(offsetState.sources, offsetState.query);
      holder.innerHTML = found.map(item => `<button type="button" role="option" class="offset-option" data-source="${escape(item.customerId)}"><span>${escape(item.label)}</span><strong>${model.formatVnd(item.outstandingVnd)}</strong></button>`).join('')
        + (found.length ? '' : `<p class="offset-none">${offsetState.sources.length ? 'Không tìm thấy sổ phù hợp' : 'Không có sổ nào đang dư tiền'}</p>`);
    }
    function renderSourceCell() {
      const holder = scope().querySelector('.offset-source-cell');
      if (!holder) return;
      const chosen = offsetState.selected;
      const text = chosen ? `Lấy từ ${chosen.label} · ${model.formatVnd(chosen.outstandingVnd)}` : 'Lấy từ sổ đang dư tiền…';
      holder.innerHTML = `<button type="button" class="offset-source-select" aria-haspopup="listbox" aria-expanded="${offsetState.open}">${escape(text)}</button><span class="cell-error offset-source-error" role="alert">${escape(offsetState.error)}</span>${offsetState.open
        ? `<div class="offset-picker" role="listbox" aria-label="Chọn sổ lấy tiền"><input class="offset-search" aria-label="Lọc theo tên khách hoặc mặt hàng" placeholder="Gõ tên khách hoặc mặt hàng để lọc…" value="${escape(offsetState.query)}" autocomplete="off"><div class="offset-options"></div></div>` : ''}`;
      renderOptions();
    }
    async function showSourceRow(entry) {
      const slot = entry.querySelector('.offset-slot');
      if (!slot || slot.querySelector('.offset-source-row')) return;
      slot.innerHTML = sourceRowHtml;
      Object.assign(offsetState, { selected: null, open: false, query: '', error: '', row: entry });
      renderSourceCell();
      await refreshSources();
      const held = document.activeElement?.matches('.offset-source-select');   // vẽ lại thay nút: trả tiêu điểm về nút mới
      renderSourceCell();
      if (held) scope().querySelector('.offset-source-select')?.focus();
    }
    // "Cấn trừ từ sổ khác…" trong menu: hiện ô chọn sổ và đứng sẵn ở đó.
    function openOffsetSource(entry) {
      const ready = showSourceRow(entry);
      scope().querySelector('.offset-source-select')?.focus();
      return ready;
    }
    function hideSourceRow(entry) {
      entry.querySelector('.offset-slot')?.replaceChildren();
      Object.assign(offsetState, { selected: null, open: false, query: '', error: '' });
    }
    function closeDialog() { document.querySelector('.offset-backdrop')?.remove(); }
    // Đã lưu mà không đọc lại được sổ (outcome.unread): màn còn nợ cũ, câu báo thay câu chung của api nên phải nói ra.
    const oldNumbers = ({ unread }) => (unread ? ' Chưa tải lại được sổ nên màn còn số cũ. Tải lại trang rồi kiểm tra.' : '');
    // Kết quả lệnh cấn trừ: thành công thì gọi done; lỗi thì ghi câu tiếng Việt từ bảng mã lỗi vào errorBox.
    function afterOffset(outcome, errorBox, done) {
      if (outcome.status === 'saved') { done(outcome); return; }
      if (outcome.status === 'error') {
        const code = outcome.result?.error;
        errorBox.textContent = model.offsetErrorMessage(code, outcome.result);
        if (code === 'OFFSET_EXCEEDS_CREDIT') refreshSources();
      }
    }
    // Cấn trừ Thử lại mà không lưu: trả lý do, đọc lại số dư và phiên bản sổ nguồn để ghi lại được ngay. Mã ngoài bảng câu cấn trừ (máy chủ
    // hỏng, mất quyền…) không nói gì về lượt gửi trước, lượt đó có thể đã ghi: trả null.
    function refusedOffset({ status, result }) {
      const why = status === 'stale' ? 'sổ vừa thay đổi' : model.offsetErrorMessage(result?.error, result);
      if (why === model.offsetErrorMessage()) return null;
      refreshSources().then(renderSourceCell);
      return why;
    }
    function showOffsetDialog(entryRow, source, amountVnd, date) {
      const preview = model.planOffsetPreview({ source, targetOutstandingVnd: BigInt(ctx.snapshot.total_outstanding_vnd), amountVnd });
      const f = model.formatVnd;
      const card = (name, view) => `<div class="offset-card"><div class="offset-card-title">Sổ ${escape(name)}</div><div class="offset-card-values"><span>${f(view.beforeVnd)}</span><span aria-hidden="true">→</span><strong>${f(view.afterVnd)}</strong></div></div>`;
      // Đặt cuối <body>, sau hộp Ghi phiếu thu còn đang mở: hộp chặn đứng sau cùng là hộp đang dùng (cong-no-modal.js).
      document.body.insertAdjacentHTML('beforeend', `<div class="offset-backdrop"><section class="offset-dialog" role="dialog" aria-modal="true" aria-labelledby="offset-dialog-title">
        <h2 id="offset-dialog-title">Xác nhận cấn trừ giữa hai sổ</h2>
        <p class="offset-sentence">Cấn trừ <strong>${f(amountVnd)}</strong> từ sổ <strong>${escape(source.label)}</strong> sang sổ <strong>${escape(ownName())}</strong>.</p>
        <div class="offset-cards">${card(source.label, preview.source)}${card(ownName(), preview.target)}</div>
        ${preview.targetNegativeVnd === null ? '' : `<p class="offset-over">Sổ ${escape(ownName())} sẽ còn ${f(preview.targetNegativeVnd)}.</p>`}
        <p class="offset-date-note">Ngày phiếu: ${escape(dateText(date))} · Hai sổ được ghi cùng lúc.</p>
        <p class="offset-dialog-error cell-error" role="alert"></p>
        <div class="offset-actions"><button type="button" class="offset-back">Thôi</button><button type="button" class="offset-confirm">Ghi cấn trừ</button></div></section></div>`);
      const box = document.querySelector('.offset-backdrop');
      const back = () => { closeDialog(); entryRow.querySelector('.receipt-amount')?.focus(); };
      box.addEventListener('keydown', keyEvent => {
        if (keyEvent.repeat) keyEvent.preventDefault();   // giữ phím Enter không tự xác nhận khi vừa gõ số tiền xong
        // Đang gửi lệnh (nút ghi đang tắt) thì Esc không đóng: kết quả hay lỗi hiện trong hộp.
        else if (keyEvent.key === 'Escape' && !box.querySelector('.offset-confirm').disabled) back();
      });
      box.querySelector('.offset-back').addEventListener('click', back);
      box.querySelector('.offset-confirm').addEventListener('click', async clickEvent => {
        const saved = outcome => {
          const { result } = outcome;
          let text = 'Đã ghi cấn trừ.';
          try {
            const done = model.parseOffsetResult(result);
            text = `Đã ghi ${done.targetPid}: cấn trừ ${f(amountVnd)} từ sổ ${source.label} (phiếu ${done.sourcePid}). Sổ đó còn ${f(preview.source.afterVnd)}.`
              + (done.overpaymentVnd > 0n ? ` Phần thừa ${f(done.overpaymentVnd)} thành ứng trước.` : '');
          } catch { /* kết quả lạ: giữ câu chung, số liệu vẫn lấy từ sổ vừa tải */ }
          closeDialog();
          ctx.afterOffsetSaved?.();
          showNotice(text + (result.target_receipt?.duplicate_reference ? ' Ghi chú trùng với phiếu khác trong sổ.' : '') + oldNumbers(outcome));
        };
        // Đang gửi thì khóa cả Thôi, như bước xem lại của phiếu thường: về sửa số lúc này thì khung không còn là lệnh đang chờ.
        const buttons = clickEvent.currentTarget.parentElement.querySelectorAll('button');
        for (const node of buttons) node.disabled = true;
        try {
          const outcome = await api.submitOffset('offset', { source_customer_id: source.customerId, source_version: source.version, date, amount_vnd: amountVnd.toString(), ...referenceFields(entryRow) });
          afterOffset(outcome, box.querySelector('.offset-dialog-error'), saved);
          if (outcome.status === 'stale' || outcome.status === 'unknown') closeDialog();
          if (outcome.status === 'unknown') ctx.followOffset(saved, refusedOffset);
        } catch (error) { showNotice(CongNoNet.messageOf(error)); closeDialog(); }
        for (const node of buttons) node.disabled = false;
      });
      // Hộp hỏi (CHUAN-GIAO-DIEN-01): "Thôi" đứng trước và nhận tiêu điểm, Enter lỡ tay không ghi cấn trừ; bấm nền không làm gì.
      box.querySelector('.offset-back').focus();
    }
    // Bấm Xem lại khi hình thức là CẤN TRỪ (`row`: phần nhập của khung Ghi phiếu thu). Trả true nếu đã xử lý; false (không mở ô
    // Lấy từ sổ) để ghi như phiếu thường.
    async function startOffset(row) {
      const sourceRow = row.querySelector('.offset-source-row');
      if (!sourceRow) return false;
      if (row.querySelector('.receipt-unknown').checked) {
        row.querySelector('.receipt-month-error').textContent = 'Cấn trừ từ sổ khác cần ngày cụ thể: bỏ tích "Không rõ ngày".';
        row.querySelector('.receipt-month').focus();
        return true;
      }
      const dateBox = row.querySelector('.receipt-date'), amountBox = row.querySelector('.receipt-amount');
      const dateError = row.querySelector('.receipt-date-error'), amountError = row.querySelector('.receipt-amount-error');
      dateError.textContent = ''; amountError.textContent = '';
      const date = dateInput(dateBox.value.trim());
      if (!validDate(date)) { dateError.textContent = model.offsetErrorMessage('INVALID_DATE'); dateBox.focus(); return true; }
      if (date > todayIso()) { dateError.textContent = model.offsetErrorMessage('FUTURE_DATE'); dateBox.focus(); return true; }
      const plan = model.planOffsetEntry({ source: offsetState.selected, amountText: amountBox.value });
      if (!plan.ok) {
        if (plan.code === 'SOURCE_REQUIRED') { offsetState.error = plan.message; renderSourceCell(); sourceRow.querySelector('.offset-source-select')?.focus(); }
        else { amountError.textContent = plan.message; amountBox.focus(); }
        return true;
      }
      offsetState.error = ''; renderSourceCell();
      showOffsetDialog(row, offsetState.selected, plan.amountVnd, date);
      return true;
    }
    // Hủy cấn trừ… ở nút ⋯ của dòng (ở bên nào cũng được): hủy cả cặp. Đổi ngày thì sửa tại ô (so-khach-v7-sua-phieu-ui.js).
    async function openOffsetReceipt(cellEl) {
      const { pid, pair, other, otherName } = cellEl.dataset;
      let otherLedger;
      try { otherLedger = await api.readOther(other); } catch (error) { showNotice(CongNoNet.messageOf(error)); return; }
      // Sổ có thể vừa vẽ lại lúc chờ đọc sổ kia: tìm lại dòng, không dùng nút cũ đã rời trang.
      const rowEl = (cellEl.isConnected ? cellEl : root.querySelector(`.row-more[data-pair="${CSS.escape(pair)}"]`))?.closest('tr');
      if (!rowEl) { showNotice(model.offsetErrorMessage('OFFSET_NOT_FOUND')); return; }
      closeOffsetVoid();
      const theirs = [...(otherLedger.receipts ?? []), ...(otherLedger.outgoing_offsets ?? [])].find(item => String(item.offset_pair_id) === pair);
      const both = `<strong>${escape(pid)}</strong> ở sổ <strong>${escape(ownName())}</strong> và <strong>${escape(theirs?.pid ?? '–')}</strong> ở sổ <strong>${escape(otherName)}</strong>`;
      // Phiếu thu xếp thành lưới nhiều cột: câu hỏi nằm trọn một hàng dưới danh sách, không chen vào giữa lưới.
      rowEl.closest('tbody').insertAdjacentHTML('afterend', `<tbody class="pay-asking"><tr class="void-prompt offset-void-prompt" data-pair="${escape(pair)}" data-other-version="${otherLedger.version}"><td colspan="${spanOf(rowEl)}"><div class="offset-void-head">Hủy cấn trừ ở cả hai sổ: ${both} — <strong>${escape((rowEl.querySelector('.receipt-sum') ?? cellEl).textContent.replace(/^[-\u2212]/, ''))}</strong></div><label>Lý do <input class="offset-void-reason" aria-label="Lý do hủy cấn trừ" aria-required="true" autocomplete="off"></label> <button type="button" class="cancel-void">Thôi</button> <button type="button" class="confirm-offset-void">Hủy cả hai dòng</button><span class="cell-error offset-void-error" role="alert"></span></td></tr></tbody>`);
      root.querySelector('.offset-void-reason').focus();
    }
    function closeOffsetVoid() { root.querySelector('.offset-void-prompt')?.closest('.pay-asking').remove(); }
    async function confirmOffsetVoid(promptRow) {
      const reason = promptRow.querySelector('.offset-void-reason').value.trim();
      const box = promptRow.querySelector('.offset-void-error');
      if (!reason) { box.textContent = model.offsetErrorMessage('VOID_REASON_REQUIRED'); return; }
      try {
        const outcome = await api.submitOffset('offsetVoid', { other_version: promptRow.dataset.otherVersion, offset_pair_id: promptRow.dataset.pair, reason });
        const done = result => afterOffset(result, box, () => showNotice(`Đã hủy cấn trừ ở cả hai sổ.${oldNumbers(result)}`));
        done(outcome);
        if (outcome.status !== 'unknown') return;
        box.textContent = 'Chưa rõ đã hủy chưa (mất kết nối). Bấm "Thử lại thao tác vừa gửi" ở đầu sổ.';
        api.afterRetry(api.pendingKey()).then(done);
      } catch (error) { box.textContent = CongNoNet.messageOf(error); }
    }
    // Ô chọn sổ nguồn nằm trong khung Ghi phiếu thu (ngoài #app): nghe ở document.
    if (typeof document.addEventListener === 'function') {
      // Bấm hàng Hình thức (kể cả ô Cấn trừ đang chọn sẵn, nên nghe cả click) là về phiếu thường.
      for (const name of ['change', 'click']) document.addEventListener(name, event => {
        const entry = event.target.matches?.('.receipt-method') && event.target.closest('.entry-form');
        if (entry) hideSourceRow(entry);
      });
      document.addEventListener('input', event => {
        if (!event.target.matches?.('.offset-search')) return;
        offsetState.query = event.target.value;
        renderOptions();
      });
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && offsetState.open) { offsetState.open = false; renderSourceCell(); scope().querySelector('.offset-source-select')?.focus(); }
      });
      document.addEventListener('click', async event => {
        if (offsetState.open && !event.target.closest?.('.offset-picker,.offset-source-select')) { offsetState.open = false; renderSourceCell(); }
        if (event.target.closest?.('.offset-source-select')) {
          if (offsetState.open) { offsetState.open = false; renderSourceCell(); return; }
          await refreshSources();
          Object.assign(offsetState, { open: true, query: '' });
          renderSourceCell();
          scope().querySelector('.offset-search')?.focus();
          return;
        }
        const option = event.target.closest?.('.offset-option');
        if (option) {
          offsetState.selected = offsetState.sources.find(item => item.customerId === option.dataset.source) ?? null;
          Object.assign(offsetState, { open: false, error: '' });
          renderSourceCell();
          offsetState.row?.querySelector('.receipt-amount')?.focus();
        }
      });
    }
    // Dòng hủy cấn trừ nằm trong sổ (#app).
    root.addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.target.matches('.offset-void-reason')) { event.preventDefault(); confirmOffsetVoid(event.target.closest('tr')); }
    });
    root.addEventListener('click', async event => {
      if (event.target.closest('.confirm-offset-void')) await confirmOffsetVoid(event.target.closest('tr'));
      if (event.target.closest('.offset-void-prompt .cancel-void')) closeOffsetVoid();
    });
    Object.assign(ctx, { todayIso, startOffset, openOffsetSource, openOffsetReceipt });
};
