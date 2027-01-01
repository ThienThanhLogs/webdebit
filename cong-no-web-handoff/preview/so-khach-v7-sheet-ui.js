/* Sổ khách V7 bản live — Đối chiếu chuyến theo Sheet: chuyến mới, ô khác Sheet, chuyến Sheet không còn, chuyến bộ chờ chọn sổ.
 * Khối giá từ Sheet sổ nợ ("Ghi … giá từ Sheet", "Lấy Sheet" cho giá) gỡ ở đợt 3 của specs/go-ma-theo-sheet-so-no.md (11/12/2026).
 * Tách từ so-khach-v7-ui.js (29/10/2026) để các PR ít đụng nhau; nạp trước so-khach-v7-ui.js,
 * dùng chung phạm vi của initLive qua ctx (hợp đồng: so-khach-v7-ctx.js). */
(window.SoKhachV7LiveParts ??= {}).sheet = ctx => {
  'use strict';
  const { root, model, api, customerId, escape, spanOf, dateText, monthKey, monthLabel, sheetFieldLabel, resolvableSheetFields, showNotice, renderSnapshot } = ctx;
    // DUYET-TAI-HANG-01 (9/11/2026): chuyến mới duyệt ngay ở hàng của nó. Tháng nào có thì viên tháng có chấm, nút "Cần xử lý" lọc ra các
    // hàng đó (SO-KHACH-MOT-TO-01 (6)): không còn dải "n chuyến mới chờ duyệt" nhắc lại điều bảng đã nói.
    const newRows = data => (data.sheet_sync?.items ?? []).filter(item => item.sync_state === 'NEW' && item.source_row != null);
    // Mọi ô có khung của một dòng cùng mở một khung đối chiếu, nên cùng đổi trạng thái mở, đóng.
    const markOpen = (row, open) => row.querySelectorAll('.sheet-diff').forEach(item => item.setAttribute('aria-expanded', String(open)));
    const closeSheetDetail = (detail, back = false) => {
      const row = detail.previousElementSibling;
      detail.remove();
      markOpen(row, false);
      if (back) row.querySelector('.sheet-diff')?.focus({ preventScroll: true });
    };
    // HANG-DOI-GIU-SO-01: đang gõ dở thì sổ hoãn vẽ, nút và khung cũ còn trên màn trong khi danh sách lệch đã đổi. Nút mang tên dòng, không mang số
    // thứ tự; khung nhớ dòng lệch người dùng đang nhìn (seenIn) để lúc chọn thì so lại.
    const sheetDiffKey = item => `${item.existing_kind}-${item.existing_id}-${item.source_row}`;   // hai dòng Sheet có thể cùng nhận một chuyến
    // Máy sắp lấy ngày sang tháng khác: tiền của chuyến (nếu có) đi theo, nên không ghi "tiền không đổi" (THEO-BOOKING-01, bản 26/12/2026).
    const sheetToMonth = item => {
      const month = monthKey(item.event_date);
      return item.machine_fields?.includes('event_date') && month !== monthKey(item.existing_values?.event_date) ? month : '';
    };
    const diffOf = key => (ctx.snapshot?.sheet_sync?.items ?? []).find(item => item.sync_state === 'CONFLICT' && sheetDiffKey(item) === key);
    const seenIn = new WeakMap();
    const openSheetDetail = button => {
      const tableRow = button.closest('tr');
      if (tableRow.nextElementSibling?.classList.contains('sheet-detail')) { closeSheetDetail(tableRow.nextElementSibling); return; }
      const trip = diffOf(button.dataset.diff);
      if (!trip) { showNotice('Dòng vừa bấm đã hết khác Sheet, không còn gì để chọn.'); return; }
      // Ô khác nhau đứng trước, mỗi ô đặt chữ trên web cạnh chữ trên Sheet; các ô giống nhau gom một dòng chữ nhạt bên dưới.
      const changedFields = [], sameFields = [];
      for (const field of ['carrier', 'shipper', 'event_date', 'origin', 'destination', 'booking']) {
        const value = field === 'event_date' ? dateText(trip.event_date) : trip[field] || '–';
        const changed = resolvableSheetFields.has(field) && (trip.changed_fields || []).includes(field);
        const webValue = field === 'event_date' ? dateText(trip.existing_values?.[field]) : trip.existing_values?.[field] || '–';
        // THEO-BOOKING-01: ô máy tự lấy thì chỉ nói khi nào; ô booking Sheet để trống không xóa số booking của sổ, chỉ ghi nhận đã xem.
        const actions = !changed ? '' : trip.machine_fields?.includes(field)
          ? `<small class="sheet-choice-hint">${field === 'event_date' && trip.event_date > ctx.todayIso() ? 'Tới ngày này máy tự lấy.' : 'Máy tự lấy trong vài phút.'}</small>`
          : field === 'booking' && !trip.booking
          ? `<small class="sheet-choice-hint">Sheet để trống booking. Sổ giữ số cũ, tiền không đổi.</small><div class="sheet-choice-actions"><button type="button" data-sheet-decision="keep_web" data-sheet-field="booking">Đã xem, hết báo</button></div>`
          : `<div class="sheet-choice-actions"><button type="button" data-sheet-decision="keep_web" data-sheet-field="${escape(field)}">Giữ web</button><button type="button" data-sheet-decision="use_sheet" data-sheet-field="${escape(field)}">Lấy Sheet</button></div>`;
        if (changed) changedFields.push(`<div class="sheet-detail-field sheet-value-conflict"><span class="sheet-detail-label">${escape(sheetFieldLabel(field))}</span>`
          + `<div class="sheet-detail-pair"><span class="sheet-detail-web">Web: <b>${escape(webValue)}</b></span><span class="sheet-detail-new">Sheet: <b>${escape(value)}</b></span></div>${actions}</div>`);
        else sameFields.push(`<span>${escape(sheetFieldLabel(field))}: ${escape(value)}</span>`);
      }
      const info = tableRow.classList.contains('sheet-info');
      const toMonth = sheetToMonth(trip);
      const heading = !model.sheetNeedsPerson(trip) ? (toMonth ? `Không cần chọn, máy tự chuyển sang tháng ${monthLabel(toMonth)}` : 'Không cần chọn, tiền không đổi')
        : info && !toMonth ? 'Chỉ đổi thông tin, tiền không đổi' : 'Sheet ghi khác sổ, cần chọn';
      const detailRow = `<tr class="sheet-detail${info ? ' sheet-info' : ''}"><td colspan="${spanOf(tableRow)}"><div class="sheet-detail-content"><div class="sheet-detail-heading"><strong>${heading}</strong><span>${escape(trip.container)}</span><button type="button" class="sheet-detail-close">Đóng</button></div>`
        + `<div class="sheet-detail-fields">${changedFields.join('')}</div>${sameFields.length ? `<p class="sheet-detail-same"><span>Các ô khác trên Sheet</span>${sameFields.join('')}</p>` : ''}<p class="sheet-detail-status" role="status" hidden></p></div></td></tr>`;
      tableRow.insertAdjacentHTML('afterend', detailRow);
      seenIn.set(tableRow.nextElementSibling, trip);
      markOpen(tableRow, true);
    };
    root.addEventListener('click', event => {
      const button = event.target.closest('.sheet-diff,.sheet-detail-close');
      if (!button) return;
      event.stopImmediatePropagation();
      if (button.matches('.sheet-diff')) openSheetDetail(button); else closeSheetDetail(button.closest('.sheet-detail'), true);
    });
    // Esc đóng khung đang mở, khi đứng trong khung hay ở dòng của nó.
    root.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.target.matches('input,select,textarea')) return;
      const row = event.target.closest('tr'), detail = row?.matches('.sheet-detail') ? row : row?.nextElementSibling?.matches('.sheet-detail') ? row.nextElementSibling : null;
      if (!detail) return;
      event.preventDefault();
      closeSheetDetail(detail, true);
    });
    root.addEventListener('click', api.tracked(async event => {
      const action = event.target.closest('[data-sheet-decision]');
      if (!action) return;
      const detail = action.closest('.sheet-detail');
      const seen = seenIn.get(detail);
      if (!seen || action.disabled) return;
      const rowKey = `${seen.existing_kind}-${seen.existing_id}`;
      // Báo ngay trong khung: băng thông báo đầu trang thường nằm ngoài màn hình khi đang ở dòng dưới.
      const detailNotice = text => {
        showNotice(text);
        const status = detail.isConnected && detail.querySelector('.sheet-detail-status');
        if (status) { status.textContent = text; status.hidden = false; }
      };
      const field = action.dataset.sheetField, trip = diffOf(sheetDiffKey(seen));
      if (!trip?.changed_fields?.includes(field) || trip[field] !== seen[field] || trip.existing_values?.[field] !== seen.existing_values?.[field]) {
        detailNotice(`Chưa đổi gì ở chuyến ${seen.container}: chỗ khác Sheet vừa thay đổi. Xem lại dòng đó rồi chọn.`);   // sổ vẽ lại ngay sau đó, khung đóng theo: câu phải tự đủ
        return;
      }
      if (field === 'event_date' && action.dataset.sheetDecision === 'use_sheet') {
        // Lấy ngày Sheet = sửa ô ngày như gõ tay: hỏi khi sang tháng khác.
        const dateCell = root.querySelector(`td.info-edit[data-kind="${CSS.escape(trip.existing_kind)}"][data-id="${CSS.escape(String(trip.existing_id))}"][data-field="event_date"]`);
        if (!dateCell) { detailNotice('Dòng này không sửa được ngày ở đây.'); return; }
        closeSheetDetail(detail);
        ctx.openInfoEdit(dateCell);
        const input = dateCell.querySelector('input');
        input.value = dateText(trip.event_date);
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        return;
      }
      // Cú bấm bị giữ lại thì nêu ô và chuyến: sổ vẽ lại là khung đóng, chỉ còn câu ở góc.
      if (api.notReady()) { detailNotice(`Chưa xử lý ô ${sheetFieldLabel(field).toLowerCase()} của chuyến ${seen.container}. ${api.notReady()}`); return; }
      action.disabled = true;
      try {
        await CongNoNet.postJson('/api/v7/sheet/resolve', { customer_id: customerId, expected_version: ctx.snapshot.version,
          snapshot_sha256: ctx.snapshot.sheet_sync.snapshot_sha256, source_row: trip.source_row,
          target_kind: trip.existing_kind, target_id: trip.existing_id, field,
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
    const flash = row => { row.classList.remove('ps-flash'); void row.offsetWidth; row.classList.add('ps-flash'); };
    root.addEventListener('click', api.tracked(async event => {
      const button = event.target.closest('.sheet-row-approve');
      if (!button || button.disabled || !ctx.snapshot) return;
      const items = newRows(ctx.snapshot);
      if (api.notReady()) { showNotice(api.notReady()); return; }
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
    // `trips`) tự xóa chuyến chưa có tiền sau REMOVE_AFTER_SECONDS của v7_inbox nếu booking vẫn không có; Giữ là cách người giữ chuyến có thật. ----
    // BOOKING-GACH-01: chuyến mà dòng booking bị gạch ngang báo ở đúng chỗ này, cùng luật. Mỗi chuyến vẫn một dòng: nhãn đứng đầu ô Tuyến,
    // bấm mới hiện hai việc. Ô hẹp thì nhãn thay chữ tuyến (CSS), tuyến đọc ở chữ rê chuột.
    const goneRows = data => [...(data.sheet_sync?.removed_items ?? []), ...(data.sheet_sync?.cancelled_items ?? []).map(item => ({ ...item, crossedOut: true }))];
    const keepRequests = new Map();
    function decorateGone(data, active) {
      for (const item of active ? goneRows(data) : []) {
        const cell = root.querySelector(`[data-row="trip-${CSS.escape(String(item.trip_id))}"] .route-cell`);
        if (!cell) continue;
        const label = item.crossedOut ? 'Booking đã hủy' : 'Booking đã xóa';
        // Máy không tự xóa chuyến có tiền, chuyến người từng Giữ, chuyến tháng cũ.
        const note = `${item.crossedOut ? 'Booking gạch ngang dòng này, tức chuyến đã hủy.' : 'Booking không còn dòng này.'} ${item.machine_deletes === true
          ? `Máy tự xóa chuyến sau khoảng 1 giờ nếu booking vẫn ${item.crossedOut ? 'gạch' : 'không có'}; chuyến có thật thì chọn Giữ chuyến.`
          : item.has_money ? 'Chuyến vẫn tính nợ tới khi xóa. Có phí hủy thì xóa xong ghi ở Điều chỉnh, kèm số container.' : 'Chuyến có thật thì chọn Giữ chuyến.'}`;
        const route = [...cell.querySelectorAll('.route-in>[data-field]')].map(part => part.textContent.trim()).filter(Boolean).join(' → ');
        const line = document.createElement('div'), tag = document.createElement('button');
        line.className = 'gone-line';
        tag.type = 'button'; tag.className = 'gone-tag'; tag.textContent = label;
        Object.assign(tag.dataset, { trip: String(item.trip_id), note, tip: [label, note, cell.querySelector('.twice-mark')?.dataset.note, route && `Tuyến: ${route}`].filter(Boolean).join('\n') });
        tag.setAttribute('aria-haspopup', 'menu');
        tag.setAttribute('aria-expanded', 'false');
        tag.setAttribute('aria-label', `${label}, chuyến ${item.container}. Giữ hay xóa`);
        line.append(tag, ...cell.childNodes);
        cell.append(line);
      }
    }
    const goneTag = id => root.querySelector(`.gone-tag[data-trip="${CSS.escape(String(id))}"]`);
    // Hai việc của một chuyến booking đã bỏ: menu của nhãn, và hai nút trong khung chi tiết trên điện thoại (so-khach-v7-phone-ui.js).
    function goneActions(id) {
      const item = ctx.snapshot ? goneRows(ctx.snapshot).find(entry => String(entry.trip_id) === String(id)) : null;
      return item ? { label: item.machine_deletes === true ? 'Máy xóa sau khoảng 1 giờ' : 'Xóa hay giữ?', items: [
        { label: 'Giữ chuyến', icon: 'keep', act: 'keep', run: () => keepTrip(item) },
        // Cùng hộp hỏi giữa màn với xóa dòng (NUT-XOA-DONG-02): số nợ trước → sau, rồi lệnh xóa nhiều dòng với một dòng.
        { label: 'Xóa chuyến…', icon: 'trash', act: 'delete', danger: true, run: () => ctx.askRows({ rows: [`trip:${item.trip_id}`] }, { back: `.gone-tag[data-trip="${CSS.escape(String(item.trip_id))}"]` }) },
      ] } : null;
    }
    const keepTrip = api.tracked(async item => {
      const request = keepRequests.get(item.trip_id) ?? { sending: false, body: { customer_id: customerId, expected_version: ctx.snapshot.version,
        idempotency_key: crypto.randomUUID(), task_kind: 'removed', target_kind: 'trip', target_id: item.trip_id, source_fingerprint: item.source_fingerprint } };
      if (request.sending) return;
      if (api.notReady()) { showNotice(api.notReady()); return; }
      keepRequests.set(item.trip_id, request);   // mất mạng giữa chừng thì lần sau gửi lại đúng lệnh cũ
      request.sending = true;
      try {
        const response = await fetch('/api/v7/sheet/tasks/keep', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request.body) });
        const result = await response.json();
        keepRequests.delete(item.trip_id);
        if (!response.ok) { showNotice(result.message || 'Chưa giữ được chuyến. Tải lại sổ để đối chiếu.'); return; }
        await api.read();
        ctx.focusIfFree(root.querySelector(`.row-more[data-more="trip:${CSS.escape(String(item.trip_id))}"]`));   // đang gõ ở ô khác thì để yên
        showNotice(`Đã giữ chuyến ${item.container}. Dòng Sheet liên quan đổi thì hỏi lại.`);
      } catch { showNotice('Chưa rõ kết quả giữ chuyến. Chọn Giữ chuyến để thử lại cùng thao tác.'); }
      finally { request.sending = false; }
    });
    root.addEventListener('click', event => {
      const tag = event.target.closest('.gone-tag');
      if (!tag) return;
      event.stopImmediatePropagation();
      const id = tag.dataset.trip, group = goneActions(id);
      if (CongNoMenu.isOpen(tag)) CongNoMenu.close();
      else if (group) CongNoMenu.open({ name: tag.getAttribute('aria-label'), opener: () => goneTag(id), groups: [group] });
    });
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
      if (api.notReady()) { showNotice(api.notReady()); return; }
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
    Object.assign(ctx, { sheetDiffKey, sheetToMonth, removedAfterRender: decorateGone, goneActions, roadChoicesAfterRender: decorateRoad });
};
