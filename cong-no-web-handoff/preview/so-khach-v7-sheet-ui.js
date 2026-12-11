/* Sổ khách V7 bản live — Đối chiếu chuyến theo Sheet: chuyến mới, ô khác Sheet, chuyến Sheet không còn, chuyến bộ chờ chọn sổ.
 * Khối giá từ Sheet sổ nợ ("Ghi … giá từ Sheet", "Lấy Sheet" cho giá) gỡ ở đợt 3 của specs/go-ma-theo-sheet-so-no.md (11/12/2026).
 * Tách từ so-khach-v7-ui.js (29/10/2026) để các PR ít đụng nhau; nạp trước so-khach-v7-ui.js,
 * dùng chung phạm vi của initLive qua ctx (hợp đồng: so-khach-v7-ctx.js). */
(window.SoKhachV7LiveParts ??= {}).sheet = ctx => {
  'use strict';
  const { root, api, customerId, escape, spanOf, dateText, monthKey, monthLabel, sheetFieldLabel, resolvableSheetFields, showNotice, renderSnapshot } = ctx;
    // DUYET-TAI-HANG-01 (9/11/2026): chuyến mới duyệt ngay ở hàng của nó; thanh việc chỉ báo số và nút "Đến chuyến".
    const newRows = data => (data.sheet_sync?.items ?? []).filter(item => item.sync_state === 'NEW' && item.source_row != null);
    function newStrip(data, active) {
      const count = active ? newRows(data).length : 0;
      return count ? `<div class="price-strip sheet-new-strip"><span><strong>${count}</strong> chuyến mới từ Sheet chờ duyệt</span><button type="button" class="sheet-new-next">Đến chuyến${count > 1 ? ' tiếp' : ''}</button></div>` : '';
    }
    // SO-GON-06: dải "cần xem" là một ô trong thanh việc.
    function decorateNew(data, active) {
      root.querySelector('.book-tasks')?.insertAdjacentHTML('afterbegin', newStrip(data, active));
    }
    const openSheetDetail = button => {
      const trip = ctx.snapshot.sheet_sync.items[Number(button.dataset.index)];
      const tableRow = button.closest('tr');
      if (tableRow.nextElementSibling?.classList.contains('sheet-detail')) {
        tableRow.nextElementSibling.remove();
        button.textContent = 'Xem';
        button.setAttribute('aria-expanded', 'false');
        return;
      }
      const sheetFields = ['carrier', 'shipper', 'event_date', 'origin', 'destination', 'booking'].map(field => {
        const value = field === 'event_date' ? dateText(trip.event_date) : trip[field] || '–';
        const changed = resolvableSheetFields.has(field) && (trip.changed_fields || []).includes(field);
        const webValue = field === 'event_date' ? dateText(trip.existing_values?.[field]) : trip.existing_values?.[field] || '–';
        // BOOKING-EDIT-01: booking đã ghi giữ nguyên, chỉ ghi nhận đã xem.
        const actions = !changed ? '' : field === 'booking'
          ? `<small class="sheet-choice-hint">Sheet sửa booking sau khi chuyến đã vào sổ. Sổ giữ booking cũ, tiền không đổi.</small><div class="sheet-choice-actions"><button type="button" data-sheet-decision="keep_web" data-sheet-field="booking">Đã xem, hết báo</button></div>`
          : `<div class="sheet-choice-actions"><button type="button" data-sheet-decision="keep_web" data-sheet-field="${escape(field)}">Giữ web</button><button type="button" data-sheet-decision="use_sheet" data-sheet-field="${escape(field)}">Lấy Sheet</button></div>`;
        return `<div class="sheet-detail-field${changed ? ' sheet-value-conflict' : ''}"><span class="sheet-detail-label">${escape(sheetFieldLabel(field))}</span>${changed ? `<span class="sheet-detail-web">Web: ${escape(webValue)}</span><strong>Sheet: ${escape(value)}</strong>${actions}` : `<strong>${escape(value)}</strong>`}</div>`;
      }).join('');
      const detailRow = `<tr class="sheet-detail"><td colspan="${spanOf(tableRow)}"><div class="sheet-detail-content"><div class="sheet-detail-heading"><strong>↳ Dữ liệu từ Sheet</strong><span>${escape(trip.container)}</span></div><div class="sheet-detail-fields">${sheetFields}</div><p class="sheet-detail-status" role="status" hidden></p></div></td></tr>`;
      tableRow.insertAdjacentHTML('afterend', detailRow);
      button.textContent = 'Đóng';
      button.setAttribute('aria-expanded', 'true');
    };
    root.addEventListener('click', event => {
      const button = event.target.closest('.sheet-diff');
      if (!button) return;
      event.stopImmediatePropagation();
      openSheetDetail(button);
    });
    root.addEventListener('click', api.tracked(async event => {
      const action = event.target.closest('[data-sheet-decision]');
      if (!action) return;
      const detail = action.closest('.sheet-detail');
      const row = detail?.previousElementSibling;
      const index = Number(row?.querySelector('.sheet-diff')?.dataset.index);
      const trip = ctx.snapshot.sheet_sync.items[index];
      if (!trip || action.disabled) return;
      const rowKey = `${trip.existing_kind}-${trip.existing_id}`;
      // Báo ngay trong khung: băng thông báo đầu trang thường nằm ngoài màn hình khi đang ở dòng dưới.
      const detailNotice = text => {
        showNotice(text);
        const status = detail.isConnected && detail.querySelector('.sheet-detail-status');
        if (status) { status.textContent = text; status.hidden = false; }
      };
      const lockedText = 'Tháng đang khóa. Mở khóa tháng (nút 🔒 ở đầu tháng) rồi bấm Lấy Sheet.';
      // Lấy Sheet đi qua ổ khóa tháng (24/10/2026); chặn trước khi gửi để khỏi nhận lỗi muộn.
      if (action.dataset.sheetDecision === 'use_sheet' && detail.closest('table.ledger')?.classList.contains('locked')) {
        detailNotice(lockedText);
        return;
      }
      if (action.dataset.sheetField === 'event_date' && action.dataset.sheetDecision === 'use_sheet') {
        // Lấy ngày Sheet = sửa ô ngày như gõ tay: hỏi khi sang tháng khác, tháng khóa thì không sửa được.
        const dateCell = root.querySelector(`td.info-edit[data-kind="${CSS.escape(trip.existing_kind)}"][data-id="${CSS.escape(String(trip.existing_id))}"][data-field="event_date"]`);
        if (!dateCell) { detailNotice(lockedText); return; }
        detail.remove();
        const diffButton = row.querySelector('.sheet-diff');
        if (diffButton) { diffButton.textContent = 'Xem'; diffButton.setAttribute('aria-expanded', 'false'); }
        ctx.openInfoEdit(dateCell);
        const input = dateCell.querySelector('input');
        input.value = dateText(trip.event_date);
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        return;
      }
      action.disabled = true;
      try {
        await CongNoNet.postJson('/api/v7/sheet/resolve', { customer_id: customerId, expected_version: ctx.snapshot.version,
          snapshot_sha256: ctx.snapshot.sheet_sync.snapshot_sha256, source_row: trip.source_row,
          target_kind: trip.existing_kind, target_id: trip.existing_id, field: action.dataset.sheetField,
          decision: action.dataset.sheetDecision, idempotency_key: crypto.randomUUID() }, { what: 'quyết định đối chiếu' });
        await api.read();
        const nextButton = root.querySelector(`[data-row="${CSS.escape(rowKey)}"] .sheet-diff`);
        if (nextButton) openSheetDetail(nextButton);
        showNotice('Đã xử lý đối chiếu.');
      } catch (error) { detailNotice(CongNoNet.messageOf(error, 'Không xử lý được dòng đối chiếu.')); action.disabled = false; }
    }));
    // Duyệt một chuyến tại hàng: cùng lệnh /api/v7/sheet/approve, chỉ dòng đó (source_rows). Chưa rõ kết quả thì bấm lại
    // gửi đúng khóa cũ để không dán trùng. Chuyến vào sổ chưa có giá nên tổng còn nợ không đổi lúc duyệt.
    const rowApprovals = new Map();
    let newJump = 0;
    const flash = row => { row.classList.remove('ps-flash'); void row.offsetWidth; row.classList.add('ps-flash'); };
    root.addEventListener('click', api.tracked(async event => {
      const button = event.target.closest('.sheet-row-approve,.sheet-new-next');
      if (!button || button.disabled || !ctx.snapshot) return;
      const items = newRows(ctx.snapshot);
      if (button.matches('.sheet-new-next')) {
        if (!items.length) return;
        const item = items[newJump++ % items.length];
        ctx.showMonth(monthKey(item.event_date));
        const row = root.querySelector(`tr[data-sheet-new="${CSS.escape(String(item.source_row))}"]`);
        if (!row) return;
        row.scrollIntoView({ block: 'center' });
        flash(row);
        row.querySelector('.sheet-row-approve')?.focus();
        return;
      }
      if (api.hasPending()) { showNotice('Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.'); return; }
      const sourceRow = Number(button.dataset.sourceRow);
      const item = items.find(entry => entry.source_row === sourceRow);
      if (!item) return;
      let body = rowApprovals.get(sourceRow);
      if (!body) {
        body = { customer_id: customerId, expected_version: ctx.snapshot.version, snapshot_sha256: ctx.snapshot.sheet_sync.snapshot_sha256,
          idempotency_key: crypto.randomUUID(), source_rows: [sourceRow] };
        rowApprovals.set(sourceRow, body);
      }
      button.disabled = true;
      button.textContent = 'Đang duyệt…';
      const what = `chuyến ${item.container} ngày ${dateText(item.event_date)}`;
      let response, result;
      try {
        response = await fetch('/api/v7/sheet/approve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        result = await response.json();
      } catch {
        button.disabled = false;
        button.textContent = 'Duyệt';
        showNotice(`Chưa rõ đã duyệt ${what} chưa. Bấm Duyệt lần nữa để thử lại đúng thao tác đó.`);
        return;
      }
      rowApprovals.delete(sourceRow);
      try { await api.read(); } catch { showNotice('Đã gửi lệnh duyệt; không tải được sổ mới. Tải lại trang để kiểm tra.'); return; }
      const added = [...root.querySelectorAll('tr[data-row^="trip-"]')].find(row => row.children[1]?.textContent.startsWith(item.container));
      if (added) { added.scrollIntoView({ block: 'center' }); flash(added); }
      showNotice(!response.ok ? result.message || `Không duyệt được ${what}.`
        : result.review_count ? `Đã duyệt ${what}, nhưng nghi trùng với chuyến đã có nên thành "chờ kiểm": bấm nhãn chờ kiểm ở hàng đó để kết luận.`
          : `Đã duyệt ${what} vào tháng ${monthLabel(monthKey(item.event_date))}. Chưa có giá nên chưa tính tiền.`);
    }));
    // ---- Sheet không còn dòng này (specs/v7-sheet-removed-trips.md): xóa qua lệnh xóa chuyến có sẵn. MAY-XOA-CHUYEN-01: máy (cờ
    // `trips`) tự xóa sau REMOVE_AFTER_SECONDS của v7_inbox nếu booking vẫn không có; Giữ là cách người giữ chuyến có thật. ----
    const removedRows = data => data.sheet_sync?.removed_items ?? [];
    const keepRequests = new Map();
    let removedJump = 0;
    function decorateRemoved(data, active) {
      const items = active ? removedRows(data) : [];
      for (const item of items) {
        const row = root.querySelector(`[data-row="trip-${CSS.escape(String(item.trip_id))}"]`);
        if (!row) continue;
        row.classList.add('sheet-removed');
        row.title = 'Booking không còn dòng này. Máy tự xóa chuyến sau khoảng 1 giờ nếu booking vẫn không có; chuyến có thật thì bấm Giữ.';
        row.insertAdjacentHTML('afterend', `<tr class="sheet-removed-notice" data-sheet-trip="${escape(item.trip_id)}"><td colspan="${spanOf(row)}"><div class="sheet-removed-content"><span class="sheet-removed-tag">Sheet không còn dòng này</span><span class="sheet-removed-actions"><button type="button" class="sheet-removed-delete" data-trip="${escape(item.trip_id)}">Xóa trên web</button><button type="button" class="sheet-removed-keep" data-trip="${escape(item.trip_id)}">Giữ</button></span></div></td></tr>`);
      }
      if (items.length) root.querySelector('.book-tasks')?.insertAdjacentHTML('beforeend', `<div class="price-strip sheet-removed-strip">Sheet không còn dòng của <strong>${items.length}</strong> chuyến đang tính trên web. Máy tự xóa sau khoảng 1 giờ nếu booking vẫn không có; chuyến có thật thì bấm Giữ. <button type="button" class="sheet-removed-next">Xem</button></div>`);
    }
    root.addEventListener('click', api.tracked(async event => {
      const button = event.target.closest('.sheet-removed-delete,.sheet-removed-keep,.sheet-removed-next,.sheet-removed-unlock');
      if (!button || !ctx.snapshot) return;
      event.stopImmediatePropagation();
      if (button.matches('.sheet-removed-unlock')) { ctx.askLock(button, button.dataset.month, false); return; }
      const items = removedRows(ctx.snapshot);
      if (button.matches('.sheet-removed-next')) {
        if (!items.length) return;
        // SO-GON-04: chuyến nằm trong tháng đang thu gọn thì hiện chi tiết tháng đó trước.
        const item = items[removedJump++ % items.length];
        ctx.showMonth(monthKey(item.month));
        const row = root.querySelector(`[data-row="trip-${CSS.escape(String(item.trip_id))}"]`);
        if (!row) return;
        row.scrollIntoView({ block: 'center' });
        row.nextElementSibling?.querySelector('.sheet-removed-delete')?.focus();
        return;
      }
      const item = items.find(entry => String(entry.trip_id) === button.dataset.trip);
      if (!item) return;
      const row = button.closest('tr');
      if (button.matches('.sheet-removed-keep')) {
        let body = keepRequests.get(item.trip_id);
        if (!body) {
          body = { customer_id: customerId, expected_version: ctx.snapshot.version, idempotency_key: crypto.randomUUID(),
            task_kind: 'removed', target_kind: 'trip', target_id: item.trip_id, source_fingerprint: item.source_fingerprint };
          keepRequests.set(item.trip_id, body);
        }
        button.disabled = true;
        try {
          const response = await fetch('/api/v7/sheet/tasks/keep', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
          const result = await response.json();
          keepRequests.delete(item.trip_id);
          if (!response.ok) { showNotice(result.message || 'Chưa giữ được chuyến. Tải lại sổ để đối chiếu.'); return; }
          await api.read();
          showNotice(`Đã giữ chuyến ${item.container}. Dòng Sheet liên quan đổi thì hỏi lại.`);
        } catch { showNotice('Chưa rõ kết quả giữ chuyến. Bấm Giữ để thử lại cùng thao tác.'); }
        finally { button.disabled = false; }
        return;
      }
      const wasOpen = row.nextElementSibling?.classList.contains('delete-prompt');
      root.querySelectorAll('.delete-prompt').forEach(prompt => prompt.remove());
      if (wasOpen) return;
      const what = `chuyến ${escape(item.container)} (${escape(dateText(item.event_date))}`;
      // Xóa chuyến tháng khóa vẫn bị chặn (24/10/2026): mở khóa là một thao tác riêng, có ghi Lịch sử.
      if (item.month_locked || row.closest('table.ledger')?.classList.contains('locked')) {
        const month = monthKey(item.month);
        row.insertAdjacentHTML('afterend', `<tr class="void-prompt delete-prompt"><td colspan="${spanOf(row)}">Tháng ${monthLabel(month)} đang khóa nên chưa xóa được ${what}). Mở khóa tháng rồi bấm lại "Xóa trên web". <button type="button" class="sheet-removed-unlock" data-month="${escape(month)}-01">Mở khóa tháng ${Number(month.slice(5))}</button> <button type="button" class="cancel-delete">Thôi</button></td></tr>`);
        row.nextElementSibling.querySelector('.sheet-removed-unlock').focus();
        return;
      }
      // Cùng hộp hỏi giữa màn với xóa dòng (NUT-XOA-DONG-02): số nợ trước → sau, rồi lệnh xóa nhiều dòng với một dòng.
      ctx.askRows({ rows: [`trip:${item.trip_id}`] }, { back: `.sheet-removed-delete[data-trip="${CSS.escape(String(item.trip_id))}"]` });
    }));
    // ---- Chuyến bộ chờ chọn sổ (WEB-CHINH-01): tab Sheet ghi container ở nhiều dòng/sổ hay lệch ngày nên máy không tự đưa vào.
    // Hiện ở sổ ứng viên đầu (server chọn), cùng lệnh với Việc cần làm (`/api/v7/sheet/road/assign`), để login người nhập cũng làm được.
    const roadRows = data => (data.sheet_road?.items ?? []).filter(item => item.sync_reason === 'NEEDS_BOOK' && item.source_fingerprint && item.candidate_books?.length);
    let roadView = false;
    let roadAsk = null;   // { fingerprint, target, version, body } khi đang hỏi xác nhận; giữ khóa để bấm lại không ghi trùng
    function decorateRoad(data, active) {
      const items = active ? roadRows(data) : [];
      if (!items.length) { roadView = false; roadAsk = null; return; }
      root.querySelector('.book-tasks')?.insertAdjacentHTML('beforeend', `<div class="price-strip road-choice-strip">Chuyến bộ chờ chọn sổ: <strong>${items.length}</strong> <button type="button" class="road-choice-toggle" aria-expanded="${roadView}">${roadView ? 'Đóng' : 'Xem'}</button></div>`);
      if (!roadView) return;
      const line = item => {
        const asked = roadAsk?.fingerprint === item.source_fingerprint ? item.candidate_books.find(book => book.id === roadAsk.target) : null;
        const options = item.candidate_books.map(book => `<option value="${escape(book.id)}"${asked?.id === book.id ? ' selected' : ''}>${escape(book.name)}</option>`).join('');
        const act = asked
          ? `<span class="road-choice-ask">Đưa vào sổ <strong>${escape(asked.name)}</strong>? Chưa có giá, nợ không đổi.</span><button type="button" class="road-choice-write primary" data-fp="${escape(item.source_fingerprint)}">Vào sổ</button><button type="button" class="road-choice-cancel">Thôi</button>`
          : `<select class="road-book" data-fp="${escape(item.source_fingerprint)}" aria-label="Sổ nhận chuyến ${escape(item.container)}"><option value="">Chọn sổ</option>${options}</select><button type="button" class="road-choice-pick" data-fp="${escape(item.source_fingerprint)}">Vào sổ</button>`;
        return `<li><div class="what">${escape(item.container)} · ${escape(dateText(item.event_date))}<small>${escape(item.message || 'Máy chưa chắc chuyến này vào sổ nào')}</small></div>${act}</li>`;
      };
      root.querySelector('.book-bar')?.insertAdjacentHTML('afterend', `<div class="price-panel road-choice-panel" role="region" aria-label="Chuyến bộ chờ chọn sổ"><ul>${items.map(line).join('')}</ul></div>`);
    }
    root.addEventListener('click', api.tracked(async event => {
      const button = event.target.closest('.road-choice-toggle,.road-choice-pick,.road-choice-cancel,.road-choice-write');
      if (!button || button.disabled || !ctx.snapshot) return;
      event.stopImmediatePropagation();
      if (button.matches('.road-choice-toggle,.road-choice-cancel')) {
        if (button.matches('.road-choice-toggle')) roadView = !roadView;
        roadAsk = null;
        renderSnapshot(ctx.snapshot);
        root.querySelector('.road-choice-toggle')?.focus();
        return;
      }
      const item = roadRows(ctx.snapshot).find(entry => entry.source_fingerprint === button.dataset.fp);
      if (!item) return;
      if (button.matches('.road-choice-pick')) {
        const target = Number(root.querySelector(`.road-book[data-fp="${CSS.escape(item.source_fingerprint)}"]`)?.value);
        if (!item.candidate_books.some(book => book.id === target)) { showNotice('Chọn sổ nhận chuyến trước.'); return; }
        button.disabled = true;
        try {
          const other = target === customerId ? ctx.snapshot : await fetch(`/api/v7/ledger?customer=${target}`).then(response => response.ok ? response.json() : null);
          if (!Number.isInteger(other?.version)) throw Error();
          roadAsk = { fingerprint: item.source_fingerprint, target, body: { customer_id: customerId, expected_version: ctx.snapshot.version,
            idempotency_key: crypto.randomUUID(), target_customer_id: target, target_version: other.version, source_fingerprint: item.source_fingerprint } };
        } catch { showNotice('Chưa đọc được sổ được chọn. Thử lại.'); button.disabled = false; return; }
        renderSnapshot(ctx.snapshot);
        root.querySelector('.road-choice-write')?.focus();
        return;
      }
      if (roadAsk?.fingerprint !== item.source_fingerprint) return;
      if (api.hasPending()) { showNotice('Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.'); return; }
      const book = item.candidate_books.find(entry => entry.id === roadAsk.target);
      button.disabled = true;
      let response, result;
      try {
        response = await fetch('/api/v7/sheet/road/assign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(roadAsk.body) });
        result = await response.json();
      } catch { button.disabled = false; showNotice('Chưa rõ kết quả. Bấm "Vào sổ" lần nữa để thử lại cùng thao tác.'); return; }
      roadAsk = null;
      if (!response.ok) { showNotice(result.message || 'Chưa đưa được chuyến vào sổ. Tải lại sổ rồi thử lại.'); await api.read().catch(() => {}); return; }
      try { await api.read(); } catch { showNotice('Đã đưa chuyến vào sổ; không tải được sổ mới. Tải lại trang để kiểm tra.'); return; }
      showNotice(result.review_count ? `Đã đưa ${item.container} vào sổ ${book?.name ?? ''}, nhưng nghi trùng nên đang chờ kiểm ở sổ đó.`
        : `Đã đưa ${item.container} vào sổ ${book?.name ?? ''}. Chưa có giá; mở sổ đó để ghi giá.`);
    }));
    Object.assign(ctx, { newTripsAfterRender: decorateNew, removedAfterRender: decorateRemoved, roadChoicesAfterRender: decorateRoad });
};
