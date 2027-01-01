/* Sổ khách V7 bản live — CHỜ KIỂM, sửa ô chuyến, chuyển tháng.
 * Ghi phiếu thu mới ở so-khach-v7-entry-ui.js (SO-GON-04), sửa ô của phiếu ở so-khach-v7-sua-phieu-ui.js; xóa/hủy dòng ở so-khach-v7-row-act-ui.js và
 * so-khach-v7-row-ask-ui.js (NUT-XOA-DONG-02).
 * Nút Xem, Hoàn tác của chuyến vừa chuyển tháng ở so-khach-v7-hoan-tac-ui.js.
 * Tách từ so-khach-v7-ui.js (29/10/2026) để các PR ít đụng nhau; nạp trước so-khach-v7-ui.js,
 * dùng chung phạm vi của initLive qua ctx (hợp đồng: so-khach-v7-ctx.js). */
(window.SoKhachV7LiveParts ??= {}).edit = ctx => {
  'use strict';
  const { root, model, api, live, escape, fmt, spanOf, dateText, dayHtml, monthKey, monthLabel, fieldNames, moved, ghosts, moneyText, reviewReasonText, todayIso, showNotice, redraw, submit } = ctx;
    // CHỜ KIỂM (NEWTRIP-01): mở dòng kết luận ngay dưới chuyến, khuôn như hỏi lý do hủy phiếu.
    const closeReview = () => {
      root.querySelectorAll('.review-prompt').forEach(item => item.remove());
      root.querySelectorAll('.review-open').forEach(item => item.setAttribute('aria-expanded', 'false'));
    };
    function openReview(button) {
      const row = button.closest('tr');
      const wasOpen = row.nextElementSibling?.classList.contains('review-prompt');
      closeReview();
      if (wasOpen) return;
      const trip = (ctx.snapshot?.trips ?? []).find(item => String(item.id) === button.dataset.trip);
      const why = Object.hasOwn(reviewReasonText, trip?.review_reason) ? reviewReasonText[trip.review_reason] : 'Nghi trùng';
      button.setAttribute('aria-expanded', 'true');
      row.insertAdjacentHTML('afterend', `<tr class="review-prompt" data-trip="${escape(button.dataset.trip)}"><td colspan="${spanOf(row)}"><div>Chuyến ${escape(trip?.container ?? '')} đang CHỜ KIỂM, chưa tính vào số dư — ${escape(why)}</div><label>Lý do kết luận <input class="review-reason" aria-label="Lý do kết luận" maxlength="500" autocomplete="off"></label> <button type="button" class="review-confirm">Tính vào sổ</button> <button type="button" class="review-reject">Loại, không tính</button> <button type="button" class="review-cancel">Thôi</button><span class="cell-error review-error" role="alert"></span></td></tr>`);
      row.nextElementSibling.querySelector('.review-reason').focus();
    }
    async function concludeReview(promptRow, decision) {
      const box = promptRow.querySelector('.review-error');
      const reason = promptRow.querySelector('.review-reason').value.trim();
      if (!reason) { box.textContent = 'Cần nhập lý do kết luận'; return; }
      if (reason.length > 500) { box.textContent = 'Lý do tối đa 500 ký tự'; return; }
      const result = await submit('tripReview', { trip_id: Number(promptRow.dataset.trip), decision, reason });
      if (result?.message) box.textContent = result.message;
    }
    // ---- NHAP-SHEET-01: một ô = một lệnh; Enter/Tab/rời ô là lưu, Esc trả lại. Server chọn kỳ nợ và phân bổ lại. ----
    const findRow = (kind, id) => kind === 'trip'
      ? (ctx.snapshot?.trips ?? []).find(row => String(row.id) === id)
      : (ctx.snapshot?.legacy_rows ?? []).find(row => String(row.id) === id);
    const rowValues = (kind, row) => kind === 'trip' ? row : row?.current ?? {};
    // ---- NHAP-NHANH-01 (specs/nhap-nhanh-01.md): gõ xong hiện ngay như Sheet, lệnh ghi nền theo hàng đợi (api.quick) ----
    // Ô vừa lưu đổi chữ tại chỗ (ô tiền: Thành tiền của dòng hiện "…" tới khi máy chủ tính); bản vá vẽ cả sổ khi rảnh.
    // Hàng đợi từ chối (đang ghi giá đã dán, lệnh trước chưa rõ kết quả…): báo như lệnh thường (băng đầu sổ vẽ lại) rồi ném tiếp.
    const quickSave = (action, fields, label) => {
      try { return api.quick(action, fields, { patch: data => model.patchLedger(data, action, fields), label }); }
      catch (error) { showNotice(error.message); throw error; }
    };
    // Lệnh giá gửi kèm phụ phí của chuyến. Phụ phí phải là số trong sổ lúc ghi, không phải số lúc mở ô hay lúc dán: câu hỏi giá
    // hoặc khung xem lại còn mở thì vẫn gõ được phụ phí cùng chuyến, gửi số cũ là trả phụ phí vừa gõ về số cũ (GIA-DON-VI-01).
    const tripNow = id => ctx.snapshot.trips.find(row => row.id === id);
    // "Vẫn ghi" ở ô giá đang chờ (so-khach-v7-gia-cho-ui.js): đúng lệnh của ô giá gõ thường. false khi trang chưa nhận lệnh, lý do đã báo.
    function writePrice(cell, value) {
      const { trip, id } = cell.dataset, row = trip ? tripNow(Number(trip)) : findRow('legacy', id);
      if (!row) return false;
      try {
        if (trip) quickSave('price', { trip_id: row.id, unit_price_vnd: value, other_fee_vnd: row.other_fee_vnd }, `Đơn giá chuyến ${row.container || 'phí lẻ'}`);
        else quickSave('legacyEdit', { legacy_row_id: Number(id), field: 'unit_price_vnd', value }, `ô ${fieldNames.unit_price_vnd} của dòng ${rowValues('legacy', row).container || 'phí lẻ'}`);
      } catch { return false; }
      if (api.lastOutcome()?.status === 'stale') return false;
      ctx.priceSaved(cell, value);
      savedInPlace(cell, fmt(value), true);
      return true;
    }
    const shownValue = (field, value) => (value === null || value === undefined ? ''
      : field === 'event_date' ? dateText(value) : field.endsWith('_vnd') ? fmt(value) : String(value));
    function savedInPlace(cell, text, money = cell.dataset?.field?.endsWith('_vnd')) {
      if (cell.dataset?.field === 'event_date') cell.innerHTML = dayHtml(text); else cell.textContent = text;
      cell.classList.add('is-saving');
      const amount = money ? cell.closest('tr[data-row]')?.lastElementChild : null;
      if (amount && !amount.contains(cell)) { amount.textContent = '…'; amount.classList.add('is-saving'); }
    }
    function startValue(kind, id, field) {
      const value = rowValues(kind, findRow(kind, id))[field];
      if (value === null || value === undefined) return '';
      return field === 'event_date' ? dateText(value) : field.endsWith('_vnd') ? fmt(value) : String(value);
    }
    function openInfoEdit(td) {
      const { kind, id, field } = td.dataset;
      if (td.querySelector('input') || !findRow(kind, id)) return;   // dòng người khác vừa xóa, màn chưa kịp vẽ
      const original = openCell(td), spot = markOf(td);
      // Giá lạ đang chờ ở ô (so-khach-v7-gia-cho-ui.js): ô mở ra với số chờ. Chưa gõ gì mà đóng thì số vẫn chờ, gõ lại đúng số đó là một lần gõ mới.
      const waiting = field === 'unit_price_vnd' ? ctx.heldValue(td) : null;
      const start = waiting === null ? startValue(kind, id, field) : fmt(waiting);
      const hint = field === 'event_date' ? ' placeholder="dd/mm/yyyy" inputmode="numeric"' : field.endsWith('_vnd') ? ' inputmode="numeric"' : '';
      td.innerHTML = `<input class="info-input${field.endsWith('_vnd') ? ' money-input' : ''}" aria-label="${escape(fieldNames[field][0].toUpperCase() + fieldNames[field].slice(1))} mới" value="${escape(start)}"${hint}><span class="cell-error" role="status"></span>`;
      const input = td.querySelector('input');
      input.focus(); input.select();
      // Giữ chính dòng hỏi, không tìm "dòng ngay dưới": khung khác Sheet hay câu hỏi CHỜ KIỂM mở sau thì chen vào giữa.
      let state = 'editing', askRow = null, sentKey = null, loi = null;   // loi: lệnh đổi ngày đang nằm ở lõi (đường nhập mới)
      const closeAsk = () => { askRow?.remove(); askRow = null; };
      const restore = () => { state = 'done'; closeAsk(); td.innerHTML = original; };
      // Ngày mới thuộc tháng khác: chưa lưu, hỏi lại ngay dưới dòng (chặn gõ nhầm 10/09 thay 10/10). Hỏi, không chặn (PHIEU-ROI-O-01). Lưu bằng
      // Enter (down) thì tiêu điểm ở Giữ ngày cũ, vì Enter lần nữa ở bảng này là nhịp mở ô hàng dưới. Rời ô bằng Tab hay chuột thì con trỏ đã
      // ở ô khác: để yên đó, vì số gõ tiếp là của ô ấy.
      function askMove(value, before, down) {
        state = 'asking';
        const asked = input.value, to = monthKey(value);
        const what = `${kind === 'trip' ? 'chuyến' : 'dòng'} ${rowValues(kind, before).container || 'phí lẻ'}`;
        td.closest('tr').insertAdjacentHTML('afterend', `<tr class="move-ask"><td colspan="${spanOf(td.closest('tr'))}"><span role="alert">Ngày ${escape(dateText(value))} thuộc tháng ${monthLabel(to)}. Chuyển ${escape(what)} sang tháng ${monthLabel(to)}?</span> <button type="button" class="move-no">Giữ ngày cũ (${escape(start)})</button> <button type="button" class="move-yes" tabindex="-1">Chuyển sang tháng ${monthLabel(to)}</button></td></tr>`);
        askRow = td.closest('tr').nextElementSibling;
        const no = askRow.querySelector('.move-no');
        // settle: ở màn 1280px nút Chuyển hiện đè ô đơn giá hàng dưới, chỗ bấm tiếp ngay sau Enter.
        window.SoKhachV7AskPrice.answers(askRow, { no, yes: askRow.querySelector('.move-yes'), settle: 500,
          back: again => { if (again || state !== 'asking') return; restore(); td.focus(); },
          // Ctrl+Z vẫn đổi được ô khi đang hỏi: chỉ chuyển đúng ngày đã hỏi, chữ khác thì xét lại từ đầu.
          agree: () => { closeAsk(); state = 'editing'; save(input.value === asked); askRow?.querySelector('.move-no').focus(); } });
        if (down) no.focus();
      }
      // down: lưu bằng Enter thì xong tiêu điểm xuống ô cùng cột ở hàng dưới (SO-GON-04, L5); Tab/rời ô thì tiêu điểm đã đi.
      const save = async (confirmedMove = false, down = false) => {
        if (state !== 'editing') return;
        if (input.value.trim() === start.trim() && !(waiting !== null && ctx.typedIn(input))) { restore(); if (down) goDown(td); return; }
        const box = td.querySelector('.cell-error');
        let value;
        try { value = model.parseCellEdit(field, input.value, todayIso()); } catch (error) { box.textContent = error.message; return; }
        if (field === 'unit_price_vnd') {
          state = 'done';   // trước khi ô đóng: gỡ ô nhập là nó mất tiêu điểm ngay, không được lưu lần nữa
          if (ctx.keepPrice(td, value || null, original)) { if (down) goDown(td); return; }
          state = 'editing';
        }
        const before = findRow(kind, id);
        if (field === 'event_date' && !confirmedMove && before && monthKey(value) !== monthKey(before.month)) { askMove(value, before, down); return; }
        // NHAP-NHANH-01: cùng tháng thì ô hiện ngay, lệnh ghi nền; chuyển tháng (đã hỏi) vẫn chờ máy chủ để dời dòng.
        // Ô ngày, ô tiền là số gõ vào ô của đường cũ; ô chữ đi cửa của tầng gửi (specs/so-khach-loi-nhap.md mục 11).
        const [action, fields] = field !== 'event_date' && !field.endsWith('_vnd') ? SoKhachV7LoiGui.chu({ kind, id }, field, value)
          : kind === 'trip' ? ['tripInfo', { trip_id: Number(id), field, value }] : ['legacyEdit', { legacy_row_id: Number(id), field, value }];
        const tell = why => showNotice(`Chưa lưu ngày ${dateText(value)} của ${kind === 'trip' ? 'chuyến' : 'dòng'} ${rowValues(kind, before).container || 'phí lẻ'}: ${why}`);
        if (field === 'event_date' && api.nhapLoi) {
          // Sổ đã đổi ngày này từ lúc mở ô: lõi chụp số đã thấy ở lúc gửi, nên chặn ở đây, không thì đè số người dùng chưa xem lúc gõ.
          if (before && startValue(kind, id, field) !== start) { state = 'done'; savedInPlace(td, startValue(kind, id, field)); api.nhapLoi.khongGhiNgay(`${kind}:${id}`, value); if (down) goDown(td); return; }
          state = 'done'; loi = api.nhapLoi.doiNgay(`${kind}:${id}`, value); state = 'editing';   // 'done': sổ vẽ lại gỡ ô là mất tiêu điểm, không lưu lần nữa
        }
        if (!confirmedMove) {
          const what = rowValues(kind, before).container || 'phí lẻ';
          let done;
          try { done = loi ?? quickSave(action, fields,`ô ${fieldNames[field]} của ${kind === 'trip' ? 'chuyến' : 'dòng'} ${what}`); }
          catch (error) {
            // Đang ghi chuỗi giá: trả ô về chữ cũ. Để ô mở thì lúc sổ vẽ lại, rời ô sẽ gửi nhầm lệnh vừa bị chặn.
            if (error.message === 'Đang ghi các giá vừa dán. Chờ xong rồi làm tiếp.') restore();
            else box.textContent = error.message;
            return;
          }
          state = 'done';
          if (field === 'unit_price_vnd') ctx.priceSaved(td, value || null);
          savedInPlace(td, shownValue(field, value));
          if (down) goDown(td);
          // Máy chủ đổi chuyến thành CHỜ KIỂM (trùng container…): báo khi lệnh đã ghi.
          done.then(outcome => {
            if (outcome?.status === 'saved' && outcome.result?.pending_review && before?.status !== 'pending_review')
              showNotice(`Đã lưu. Chuyến thành CHỜ KIỂM, chưa tính vào số dư — ${reviewReasonText[outcome.result.reason] ?? 'nghi trùng'}.`);
          });
          return;
        }
        // Esc chỉ thôi được khi lệnh chưa đi ('saving': còn chờ ô trước lưu xong). Đi rồi ('sent') thì ô ở lại tới khi có kết quả của đúng lệnh
        // này, kể cả mất mạng rồi Thử lại: hiện ngày cũ trong khi chuyến sang tháng khác là giấu một lần chuyển tiền.
        const oldIso = rowValues(kind, before).event_date;
        state = loi ? 'sent' : 'saving'; input.readOnly = true; sentKey = null;
        if (!loi) await submit(action, fields, { wanted: () => state === 'saving', onSend: key => { state = 'sent'; sentKey = key; } });
        if (state === 'done') return;
        const known = loi ? await loi : sentKey && (api.outcomeOf(sentKey) ?? await api.afterRetry(sentKey)), result = known?.status === 'error' ? known.result : null;
        if (state === 'done') return;   // Esc vừa rút được lệnh còn chờ
        if (known?.status === 'stale' && !known.unread) tell(live.stale);   // unread: câu "Tải lại trang" đang đứng đó
        if (result?.error === 'NO_CHANGE') { if (td.isConnected) restore(); if (down) goDown(findMark(spot)); return; }
        if (result?.message) {
          state = 'editing'; input.readOnly = false; box.textContent = result.message;
          if (!td.isConnected) tell(result.message);
          else focusIfFree(input);   // đang gõ ở ô khác thì không giành tiêu điểm
          return;
        }
        state = 'done';
        // Sau khi lưu, sổ đã tải lại: báo những gì người dùng không thấy ngay trên dòng đang sửa.
        const after = findRow(kind, id);
        // Đang gõ dở ô khác thì sổ chưa vẽ lại: tự đóng ô này, không thì sổ chờ nó mãi (paintWhenFree).
        if (td.isConnected) savedInPlace(td, shownValue(field, after ? rowValues(kind, after)[field] : null));
        if (kind === 'trip' && after?.status === 'pending_review' && before?.status !== 'pending_review')
          showNotice(`Đã lưu. Chuyến thành CHỜ KIỂM, chưa tính vào số dư — ${reviewReasonText[after.review_reason] ?? 'nghi trùng'}.`);
        // Lõi không ghi (người khác vừa đổi): không dựng dòng mờ, nút Hoàn tác ở đó sẽ đè số của họ.
        if (before && after && monthKey(before.month) !== monthKey(after.month) && !(loi && known.status !== 'saved')) {
          const rowKey = `${kind}-${id}`;
          const back = ghosts.findIndex(ghost => `${ghost.kind}-${ghost.id}` === rowKey && ghost.month === monthKey(after.month));
          if (back >= 0) { ghosts.splice(back, 1); moved.delete(rowKey); }   // sửa ngày về tháng cũ = như Hoàn tác
          else {
            for (let index = ghosts.length - 1; index >= 0; index--) if (`${ghosts[index].kind}-${ghosts[index].id}` === rowKey) ghosts.splice(index, 1);
            ghosts.push({ kind, id, month: monthKey(before.month), to: monthKey(after.month), container: rowValues(kind, after).container, oldIso });
            moved.set(rowKey, monthKey(before.month));
          }
          if (redraw()) ctx.showRow(rowKey);   // đang gõ dở ô khác thì không nhảy tháng; dòng mờ ở tháng cũ có nút Xem
        }
        if (down) goDown(findMark(spot));
      };
      input.addEventListener('keydown', keyEvent => {
        if (keyEvent.key === 'Escape') { keyEvent.stopPropagation(); if (state === 'sent' && !loi?.rut()) td.querySelector('.cell-error').textContent = live.sent; else { restore(); td.focus(); } return; }
        if (keyEvent.key === 'Enter') { keyEvent.preventDefault(); keyEvent.stopPropagation(); save(false, true); }
      });
      // Tab hoặc bấm ra ngoài: lưu như Sheet; ô lỗi giữ nguyên ô nhập kèm lý do. Sang cửa sổ khác thì trang mất tiêu điểm chứ người
      // dùng chưa rời ô: chữ gõ dở ở lại (PHIEU-ROI-O-01).
      input.addEventListener('blur', () => { if (document.hasFocus()) save(); });
      // Quay lại ô khi đang hỏi chuyển tháng là sửa tiếp: bỏ câu hỏi của ngày cũ.
      input.addEventListener('focus', () => { if (state === 'asking') { closeAsk(); state = 'editing'; } });
    }
    // Esc đóng bảng Lịch sử (audit UX 31/10/2026), trừ khi Esc thuộc ô đang sửa ngoài bảng hoặc một hộp khác đang mở (hộp đó tự đóng trước).
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !ctx.historyOpen || event.defaultPrevented) return;
      const inPanel = root.querySelector('.history-panel')?.contains(event.target);
      if (!inPanel && (event.target.matches?.('input,select,textarea') || event.target.closest?.('[role="dialog"],[aria-modal="true"],.fee-drawer,.image-viewer')
        || document.querySelector('[aria-modal="true"]:not([hidden]),.offset-backdrop'))) return;
      ctx.setHistory(false);
    });
    root.addEventListener('click', async event => {
      const infoEdit = event.target.closest('.info-edit');
      if (infoEdit) { if (!ctx.heldClick(event, infoEdit)) openInfoEdit(infoEdit); return; }
      const reviewOpen = event.target.closest('.review-open');
      if (reviewOpen) { openReview(reviewOpen); return; }
      const reviewRow = event.target.closest('.review-prompt');
      if (reviewRow) {
        if (event.target.closest('.review-cancel')) { closeReview(); return; }
        if (event.target.closest('.review-confirm')) { await concludeReview(reviewRow, 'confirm'); return; }
        if (event.target.closest('.review-reject')) { await concludeReview(reviewRow, 'reject'); return; }
      }
      if (event.target.closest('.history-toggle')) { ctx.setHistory(!ctx.historyOpen); return; }
      if (event.target.closest('.history-close')) { ctx.setHistory(false); return; }
      if (event.target.closest('.retry-command')) { await api.retry(); return; }
      // Ô tìm khách nằm trên đầu trang, trôi mất khi cuộn: nút ở thanh tiêu đề đưa về đó và mở danh sách.
      if (event.target.closest('.change-customer')) { window.scrollTo(0, 0); live.showCustomers(); return; }
      const add = event.target.closest('.add-month-adjustment');
      if (add) {
        const row = add.closest('tr');
        // Dòng sửa điều chỉnh (data-edit) đứng sát trên không phải dòng thêm: vẫn chèn dòng thêm mới.
        if (!row.previousElementSibling?.matches('.month-adjustment-input:not([data-edit])')) row.insertAdjacentHTML('beforebegin',
          // Ô số tiền nằm dưới cột Thành tiền: số cột đổi theo sổ (cột phụ phí riêng, cột Shipper chỉ hiện khi có dữ liệu).
          `<tr class="month-adjustment-input" data-month="${escape(add.dataset.month)}"><td colspan="${ctx.columns.trip() - 1}">Điều chỉnh cả tháng · <label>Ghi chú <input class="month-note" aria-label="Ghi chú điều chỉnh cả tháng"></label></td><td><input class="month-amount" aria-label="Số điều chỉnh cả tháng" placeholder="+5.000.000"><span class="cell-error" role="status"></span></td></tr>`);
        row.previousElementSibling.querySelector('.month-amount').focus(); return;
      }
      const editable = event.target.closest('td.editable');
      if (editable && !editable.querySelector('input') && !ctx.heldClick(event, editable)) {
        const trip = tripNow(Number(editable.dataset.trip));
        if (!trip) return;   // như trên
        const field = editable.dataset.field;
        const original = openCell(editable), waiting = field === 'unit_price_vnd' ? ctx.heldValue(editable) : null;   // giá lạ đang chờ, như openInfoEdit
        const start = waiting !== null ? fmt(waiting) : trip[field] === null ? '' : fmt(trip[field]);
        // GIA-BOOKING-01: chuyến chưa giá có giá booking đọc chắc thì ô mở ra đã điền sẵn giá đó, chọn cả để gõ đè. Chỉ Enter mới ghi
        // (giá lạ thì chờ ở ô như giá gõ); rời ô mà chưa gõ gì thì không ghi, vì người chưa xác nhận giá gợi ý. Tự gõ đúng số đó thì là đã xác nhận.
        const booking = waiting === null && field === 'unit_price_vnd' && trip.is_missing_price ? model.bookingHint(ctx.snapshot, trip) : null;
        const suggested = booking?.unit ? fmt(booking.unit) : '';
        const note = suggested ? `<span class="cell-unit booking-note">giá booking, đồng · Enter để ghi${booking.fee != null ? ` · phụ phí ${escape(fmt(booking.fee))} gõ ở cột phụ phí` : ''}</span>` : '';
        editable.innerHTML = `<input class="money-input" aria-label="${field === 'unit_price_vnd' ? 'Đơn giá mới' : 'Phụ phí mới'}" value="${escape(suggested || start)}">${note}<span class="cell-error" role="status"></span>`;
        const input = editable.querySelector('input'); input.focus(); input.select();
        // SO-GON-04 (L5): Enter lưu rồi xuống ô cùng cột hàng dưới; Tab rời ô cũng lưu như ô chữ. Không đổi gì thì chỉ đóng ô nhập, và đóng
        // ngay, không hẹn nhịp sau: ô nhập cũ còn nằm lại thì người quay lại ô này gõ mất chữ số đầu.
        // Sửa 13/11/2026 (NHAP-SHEET-01: rời ô là lưu): bấm chuột ra ngoài ô cũng lưu như ô chữ; trước đây số gõ nằm lại trong ô
        // nhập mà không gửi đi. `state` chặn lưu hai lần (Enter/Tab rồi tới lúc mất tiêu điểm) và lưu sau Esc.
        let state = 'editing';
        const commit = async ({ leaving, down }) => {
          if (state !== 'editing') return;
          const text = input.value.trim(), typed = ctx.typedIn(input);
          if (text === start && !(waiting !== null && typed) || leaving && suggested && text === suggested && !typed) {
            state = 'done'; editable.innerHTML = original;
            if (down) goDown(editable);
            return;
          }
          // NHAP-NHANH-01: giá hiện ngay, lệnh ghi nền.
          try {
            const value = moneyText(input.value, true);
            if (field === 'unit_price_vnd') {
              state = 'done';
              if (ctx.keepPrice(editable, value, original)) { if (down) goDown(editable); return; }
              state = 'editing';
            }
            const now = tripNow(trip.id) ?? trip;
            quickSave('price', { trip_id: trip.id, unit_price_vnd: field === 'unit_price_vnd' ? value : now.unit_price_vnd,
              other_fee_vnd: field === 'other_fee_vnd' ? value : now.other_fee_vnd }, `Đơn giá chuyến ${trip.container || 'phí lẻ'}`);
            state = 'done';
            if (field === 'unit_price_vnd') ctx.priceSaved(editable, value);
            savedInPlace(editable, value === null ? '' : fmt(value), true);
          } catch (error) { editable.querySelector('.cell-error').textContent = error.message; return; }
          if (down) goDown(editable);
        };
        const save = keyEvent => {
          if (keyEvent.key === 'Escape') { state = 'done'; editable.innerHTML = original; editable.focus(); return; }
          const leaving = keyEvent.key === 'Tab';
          if (keyEvent.key !== 'Enter' && !leaving) return;
          commit({ leaving, down: !leaving });
          if (!leaving) keyEvent.preventDefault();
        };
        input.addEventListener('keydown', save);
        input.addEventListener('blur', () => { if (document.hasFocus() && editable.contains(input)) commit({ leaving: true, down: false }); });
        return;
      }
    });
    // GIA-O-01 (A): như Sheet, đứng ở ô Đơn giá gõ một chữ số là mở ô với chữ số đó, thay giá cũ. Enter vẫn mở với giá đang có.
    // Chỉ ô Đơn giá (ô chuyến lưu bằng Enter/Tab; ô sổ gốc như mọi ô chữ). Ô chữ khác lưu khi rời ô nên không mở bằng phím gõ.
    root.addEventListener('keydown', event => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || !/^[0-9]$/.test(event.key)) return;
      const cell = event.target;
      if (!cell.matches?.('td.editable[data-field="unit_price_vnd"],.info-edit[data-field="unit_price_vnd"]') || cell.querySelector('input')) return;
      event.preventDefault();
      cell.click();
      const input = cell.querySelector('input.money-input');
      if (!input) return;
      input.value = event.key;
      input.setSelectionRange(1, 1);
      input.dispatchEvent(new Event('input', { bubbles: true }));   // chữ số đó là phím gõ thật
    });
    // ---- GIA-O-01 (B): dán cả cột giá vào ô Đơn giá đang đứng (chép từ Sheet/Excel) ----
    // Chưa ghi gì: khung xem lại ngay dưới dòng (.price-panel nên sổ không tự vẽ lại khi đang xem). Ghi thì gửi lần lượt
    // (api.submitSeries), sổ đọc lại một lần ở cuối. Một cột: theo thứ tự dòng từ chuyến đang đứng; có cột container: ghép theo container.
    let pastePlan = null, pasteFrom = null, pasteWriting = false;
    const closePaste = (back = true) => {
      if (pasteWriting) return;   // đang ghi: đóng khung sẽ tưởng là đã hủy, mà lệnh vẫn chạy tới hết
      root.querySelectorAll('.paste-review').forEach(row => row.remove());
      pastePlan = null;
      if (back) (pasteFrom?.isConnected ? pasteFrom : findMark(pasteFrom && markOf(pasteFrom)))?.focus();
    };
    const priceText = value => (value === null ? 'chưa có giá' : `${fmt(value)} đ`);
    const feeText = value => (value === null ? 'trống' : `${fmt(String(value))} đ`);
    // `fee`: null khi dán cột Đơn giá; { typeId, name } khi dán cột phụ phí riêng (PHU-PHI-01). Cùng khung, cùng luật bỏ qua.
    function pasteHtml(plan, parsed, fee = null) {
      const noun = fee ? `${fee.name}` : 'giá';
      const errors = parsed.errors;
      const writes = plan?.writes ?? [];
      const skipped = (plan?.items ?? []).filter(item => item.status === 'skip');
      const same = (plan?.items ?? []).filter(item => item.status === 'same').length;
      const blank = (plan?.items ?? []).filter(item => item.status === 'empty').length;
      const rest = [same ? `${same} chuyến ${fee ? 'số' : 'giá'} như đang có` : '', blank ? `${blank} dòng trống` : ''].filter(Boolean).join(', ');
      const before = item => (fee ? feeText(item.oldVnd) : priceText(item.oldPriceVnd));
      const after = item => (fee ? feeText(item.amountVnd) : priceText(item.priceVnd));
      const doubtText = fee ? { small: 'dưới 10.000 đ: nghi sai đơn vị', large: 'trên 100 triệu đ: nghi thừa số 0' } : SoKhachV7GiaLa.REASONS;
      const notes = item => [item.overwrite ? `ghi đè ${fee ? 'số' : 'giá'} đang có` : '', fee && !item.counted ? 'chuyến chưa có giá: chưa cộng vào nợ' : '',
        item.doubt ? `${fee ? '' : 'giá '}${doubtText[item.doubt]}` : ''].filter(Boolean);
      // "Dòng N" theo dòng đã dán để đối chiếu với nguồn chép.
      const list = [...writes.map(item => `<li><div class="what">Dòng ${item.line} · ${escape(item.container)} · ${escape(dateText(item.date))} · ${escape(before(item))} → <strong>${escape(after(item))}</strong>`
          + `${notes(item).length ? `<small>${notes(item).map(escape).join(' · ')}</small>` : ''}</div></li>`),
        ...skipped.map(item => `<li class="paste-skip"><div class="what">Dòng ${item.line}${item.container ? ` · ${escape(item.container)}` : ''} · không ghi: ${escape(item.reason)}</div></li>`)].join('');
      if (errors.length) {
        return `<div class="price-panel err" role="alert" aria-label="Chưa dán được ${escape(noun)}"><p><strong>Chưa dán được: chưa ghi gì.</strong></p><ul>${errors.slice(0, 8).map(text => `<li><div class="what">${escape(text)}</div></li>`).join('')}</ul>`
          + '<div class="price-actions"><button type="button" class="paste-cancel">Đóng</button></div></div>';
      }
      if (!writes.length) {
        return `<div class="price-panel err" role="alert" aria-label="Không có ${escape(noun)} để ghi"><p><strong>Không có ${escape(noun)} nào để ghi.</strong>${rest ? ` ${escape(rest)}.` : ''}</p><ul class="paste-list">${list}</ul>`
          + '<div class="price-actions"><button type="button" class="paste-cancel">Đóng</button></div></div>';
      }
      const how = parsed.mode === 'container' ? 'Ghép theo số container.' : 'Theo thứ tự dòng, từ chuyến đang đứng trở xuống.';
      const overwrite = writes.filter(item => item.overwrite).length, doubt = writes.filter(item => item.doubt).length;
      const flags = [overwrite ? `${overwrite} chuyến ghi đè ${fee ? 'số' : 'giá'} đang có` : '',
        doubt ? `${doubt} ${fee ? 'số ngoài khoảng thường gặp, nghi sai đơn vị' : 'giá khác thường, nghi sai đơn vị hay số 0'}` : ''].filter(Boolean).join(', ');
      const label = fee ? `Ghi ${writes.length} ô ${fee.name}` : `Ghi ${writes.length} giá`;
      return `<div class="price-panel confirm" role="region" aria-label="Xem lại ${escape(noun)} dán"><p><strong>Ghi ${escape(noun)} cho ${writes.length} chuyến?</strong> ${how} Tổng còn nợ `
        + `${escape(model.formatVnd(plan.beforeVnd))} đ → <strong>${escape(model.formatVnd(plan.afterVnd))} đ</strong>${plan.vatExcluded ? ` ${model.VAT_PREVIEW_NOTE}` : ''}.${rest ? ` Bỏ qua ${escape(rest)}.` : ''} Mỗi chuyến ghi Lịch sử riêng.</p>${flags ? `<p class="paste-flags">Lưu ý: ${escape(flags)}.</p>` : ''}`
        + `<ul class="paste-list">${list}</ul><div class="price-actions"><button type="button" class="paste-write primary">${escape(label)}</button>`
        + '<button type="button" class="paste-cancel">Thôi</button></div></div>';
    }
    // Dán vào ô Đơn giá hoặc ô cột phụ phí riêng đang sửa được (chuyến đã duyệt).
    root.addEventListener('paste', event => {
      const cell = event.target.closest?.('td.editable[data-field="unit_price_vnd"],td.fee.own.fee-edit[data-fee-type]');
      if (!cell || cell.querySelector('input')) return;   // đang gõ trong ô: dán như chữ thường
      const text = event.clipboardData?.getData('text/plain') ?? '';
      if (!text.trim()) return;
      event.preventDefault();
      // Excel trên Windows chép kèm ảnh các ô: không để ảnh đó đi tiếp tới phần ảnh chứng từ (nghe ở document).
      event.stopPropagation();
      if (pasteWriting) return;
      // COT-CUOC-TAU-01: ô Nội địa ("domestic") dán như cột phụ phí riêng, ghi bằng lệnh tripDomestic, nợ không đổi.
      const domestic = cell.dataset.feeType === 'domestic';
      const typeId = domestic ? 'domestic' : cell.dataset.feeType ? Number(cell.dataset.feeType) : null;
      const fee = typeId === null ? null : { typeId, name: domestic ? model.PART_NAMES.domestic : ctx.feeTypeName(typeId) };
      const sign = domestic ? 'domestic' : fee ? model.feeSign((ctx.feeTypes ?? []).find(type => Number(type.id) === typeId)) : null;
      const parsed = fee ? model.parseFeePaste(text, sign) : model.parsePricePaste(text);
      const rows = shownRows(cell);
      const order = rows.slice(rows.indexOf(cell.closest('tr'))).map(row => row.dataset.row);
      let plan = null;
      const planOn = data => (fee ? model.planFeePaste(parsed, data, order, typeId) : model.planPricePaste(parsed, data, order));
      if (!parsed.errors.length) {
        try { plan = planOn(ctx.snapshot); }
        catch { parsed.errors.push('Chưa đọc được số tiền của sổ. Tải lại sổ rồi dán lại.'); }
      }
      closePaste(false);
      pasteFrom = cell;
      // last: dòng cuối của bảng mà lượt dán có số (chữ dán đã bỏ các dòng trống ở cuối); ghép theo số container thì các dòng không liền nhau nên không có.
      const end = plan && parsed.mode !== 'container' ? Math.min(order.length, plan.items.length) : 0;
      const last = end ? order[end - 1] : null;
      pastePlan = plan?.writes.length ? { ...plan, fee, last, after: end ? order[end] ?? 'DUNG' : null } : null;
      cell.closest('tr').insertAdjacentHTML('afterend', `<tr class="paste-review"><td colspan="${spanOf(cell.closest('tr'))}">${pasteHtml(plan, parsed, fee)}</td></tr>`);
      root.querySelector('.paste-review .paste-cancel')?.focus();
      // Lõi nhập: ô đang lưu thì sổ vẽ lại lúc khung còn mở, so-khach-v7-cau-hoi-mo.js giữ khung.
      const box = root.querySelector('.paste-review');
      if (ctx.loiViec && box && plan) window.SoKhachV7OpenAsks.keepPaste(box, plan, planOn, () => pasteWriting, next => pasteHtml(next, parsed, fee));
    });
    root.addEventListener('click', async event => {
      if (event.target.closest('.paste-cancel')) { closePaste(); return; }
      const write = event.target.closest('.paste-write');
      if (!write || !pastePlan) return;
      const loi = !!(ctx.loiViec && api.nhapLoi);   // lõi giữ hàng đợi: qua cùng cửa chờ, chỉ khác cách gửi (mỗi ô một lệnh có số đã thấy)
      const plan = pastePlan, back = pasteFrom && markOf(pasteFrom), label = write.textContent;
      const cancel = write.closest('.price-actions')?.querySelector('.paste-cancel');
      write.disabled = true; write.textContent = 'Đang ghi…';
      if (cancel) cancel.disabled = true;
      pastePlan = null; pasteWriting = true;
      const over = (loi ? ctx.loiSapDan : ctx.heldPaste)(plan.items.filter(item => item.status === 'write' || item.status === 'same')   // con trỏ tính là đã dán từ lúc này
        .map(item => ({ key: `trip-${item.tripId}`, value: String(plan.fee ? item.amountVnd : item.priceVnd), fee: plan.fee?.typeId ?? null })), pasteFrom, plan.last);
      let moved = false;   // người dùng đã sang gõ ô khác trong lúc ghi (HANG-DOI-GIU-SO-01)
      const leave = () => { moved = true; };
      root.addEventListener('focusin', leave);
      // Phụ phí: mỗi chuyến một lệnh "đặt loại = số" như gõ ô cột riêng (fee-ui), không đụng khoản loại khác.
      const action = !plan.fee ? 'price' : plan.fee.typeId === 'domestic' ? 'tripDomestic' : 'feeSet';
      // label: tên ô như lúc gõ tay, để câu "Chưa lưu …" nêu đúng ô khi lượt dán bị trả lại.
      const nameOf = item => `${plan.fee ? `${plan.fee.name} của` : 'Đơn giá chuyến'} ${item.container || 'phí lẻ'}`;
      const list = action === 'tripDomestic' ? plan.writes.map(item => ({ label: nameOf(item), trip_id: item.tripId, domestic_vnd: item.amountVnd }))
        : plan.fee ? plan.writes.map(item => ({ label: nameOf(item), target: { trip_id: item.tripId }, fee_type_id: plan.fee.typeId, amount_vnd: item.amountVnd }))
        : () => plan.writes.map(item => ({ label: nameOf(item), trip_id: item.tripId, unit_price_vnd: item.priceVnd, other_fee_vnd: (tripNow(item.tripId) ?? { other_fee_vnd: item.otherFeeVnd }).other_fee_vnd ?? null }));
      let cho;   // lõi: còn lệnh đứng lại
      try { cho = await api.submitSeries(action, list, undefined, loi ? () => api.nhapLoi.dan(ctx.loiViec, plan) : null) === 'cho'; }
      catch (error) {
        over(false); pasteWriting = false; pastePlan = plan;
        write.disabled = false; write.textContent = label;
        if (cancel) cancel.disabled = false;
        showNotice(error.message); return;
      } finally { pasteWriting = false; root.removeEventListener('focusin', leave); }
      // Xong, dừng hay chưa rõ: khung không còn việc gì (đọc lại sổ lỗi thì khung còn trong DOM, đóng nốt để không kẹt).
      closePaste(false); over(true);
      // Đang gõ ở ô khác thì để yên: lấy tiêu điểm lúc này là phần gõ nốt rơi vào ô khác hay mất. Không thì về ô đã dán vào (sổ đã vẽ lại, khung
      // xem lại mất theo), hoặc tới "Thử lại thao tác vừa gửi" ở đầu sổ khi chưa rõ kết quả.
      const chuaRo = (cho || api.lastOutcome()?.status === 'unknown') && root.querySelector('.retry-command');
      if (!moved) (chuaRo || findMark(back))?.focus();
    });
    root.addEventListener('keydown', event => {
      if (event.key === 'Escape' && event.target.closest?.('.paste-review')) { event.preventDefault(); closePaste(); }
    });
    // SUA-DC-THANG-01: ⋯ → "Sửa điều chỉnh…" mở dòng nhập như "+ Điều chỉnh cả tháng", điền sẵn số và ghi chú, thay chỗ dòng
    // (dòng gốc ẩn, Esc trả lại). Enter gửi một lệnh sửa; máy chủ ghi dòng mới rồi xóa dòng cũ, sổ đọc lại.
    function editAdjustment(id) {
      const adjustment = (ctx.snapshot?.adjustments ?? []).find(row => String(row.id) === String(id));
      const row = root.querySelector(`.row-more[data-more="adjustment:${CSS.escape(String(id))}"]`)?.closest('tr');
      if (!adjustment || !row) { showNotice('Dòng này không còn trong sổ. Sổ vừa thay đổi?'); return; }
      root.querySelectorAll('.month-adjustment-input[data-edit]').forEach(item => { item.previousElementSibling.hidden = false; item.remove(); });
      const amount = String(adjustment.amount_vnd);
      const shown = CongNoFormat.money(BigInt(amount), { sign: true });   // khoản điều chỉnh: "+1.200" hoặc "−350"
      row.hidden = true;
      row.insertAdjacentHTML('afterend', `<tr class="month-adjustment-input" data-edit="${escape(String(id))}" data-month="${escape(adjustment.month)}">`
        + `<td colspan="${ctx.columns.trip() - 1}">Sửa điều chỉnh cả tháng · <label>Ghi chú <input class="month-note" aria-label="Ghi chú điều chỉnh cả tháng" `
        + `value="${escape(adjustment.note ?? '')}"></label></td><td><input class="month-amount" aria-label="Số điều chỉnh cả tháng" `
        + `value="${escape(shown)}"><span class="cell-error" role="status"></span></td></tr>`);
      const input = row.nextElementSibling.querySelector('.month-amount');
      input.focus();
      input.select();
    }
    root.addEventListener('keydown', async event => {
      if (event.key !== 'Enter') return;
      if (event.target.matches('td.editable,td.receipt,.info-edit,small.receipt-ref')) { event.preventDefault(); event.target.click(); return; }
      if (event.target.matches('.month-amount,.month-note')) {
        event.preventDefault();
        const row = event.target.closest('tr');
        try {
          // Nhận cả dấu trừ "−" (U+2212) mà ô sửa điền sẵn từ số trên màn.
          const amount = row.querySelector('.month-amount').value.trim().replace(/^\u2212/, '-');
          const negative = amount.startsWith('-');
          const digits = moneyText(negative || amount.startsWith('+') ? amount.slice(1) : amount);
          if (digits === '0') throw Error(row.dataset.edit ? 'Số điều chỉnh phải khác 0. Muốn bỏ dòng thì dùng Xóa điều chỉnh.' : 'Số điều chỉnh phải khác 0.');
          if (row.dataset.edit) {
            const old = (ctx.snapshot?.adjustments ?? []).find(item => String(item.id) === row.dataset.edit);
            const value = negative ? '-' + digits : digits, note = row.querySelector('.month-note').value.trim();
            // Không đổi gì: đóng dòng sửa, không gửi lệnh.
            if (old && String(old.amount_vnd) === value && (old.note ?? '') === note) {
              row.previousElementSibling.hidden = false;
              row.remove();
              root.querySelector(`.row-more[data-more="adjustment:${CSS.escape(row.dataset.edit)}"]`)?.focus();
              return;
            }
            await submit('monthAdjustEdit', { adjustment_id: Number(row.dataset.edit), amount_vnd: value, note });
            return;
          }
          await submit('monthAdjust', { debt_month: row.dataset.month,
            amount_vnd: negative ? '-' + digits : digits, note: row.querySelector('.month-note').value.trim() });
        }
        catch (error) { showNotice(error.message); }
      }
    });
    // ---- Bàn phím trong bảng chuyến (SO-GON-04, L5) ----
    // Một ô nhận ra bằng thẻ + lớp đầu + các thuộc tính data-*: sổ vẽ lại (thay cả #app) sau mỗi lệnh vẫn tìm lại đúng ô đó.
    // Ô chỉ đọc không có data-*: nhận ra bằng dòng (data-row) + vị trí cột.
    // Nút giống hệt nhau thì nhớ thêm thứ tự và số nút cùng dạng lúc ghi. data-tip* là chữ rê chuột: ghi chú của chuyến đổi thì đổi theo, nên bỏ qua.
    // data-presence và lớp presence-* là dấu người khác đang đứng trên ô (so-khach-v7-presence-ui.js): họ tới, đi lúc nào cũng được,
    // và ô vẽ lại chưa có dấu đó, nên không được tính vào việc nhận ra ô. data-cut* cũng vậy: chữ, số đang bị cắt (so-khach-v7-kieu-bang-ui.js), vẽ lại
    // là cột giãn ra, dấu mất; nhiều ô cùng mang một dấu.
    const dataOf = el => Object.entries(el.dataset).filter(([name]) => !/^(tip|cut|presence)/.test(name));
    function markOf(el) {
      const row = el.matches('td') && !dataOf(el).length ? el.closest('tr[data-row]') : null;
      if (row) return { row: row.dataset.row, index: el.cellIndex };
      const mark = { tag: el.tagName.toLowerCase(), cls: [...el.classList].find(name => !name.startsWith('presence-')) ?? '', data: dataOf(el) };
      const same = sameAs(mark);
      return Object.assign(mark, { nth: same.indexOf(el), count: same.length });
    }
    function sameAs(mark) {
      if (!mark.cls && !mark.data.length) return [];
      const attr = name => `data-${name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`;
      const selector = mark.tag + (mark.cls ? `.${CSS.escape(mark.cls)}` : '') + mark.data.map(([name, value]) => `[${attr(name)}="${CSS.escape(value)}"]`).join('');
      return [...root.querySelectorAll(selector)].filter(el => dataOf(el).length === mark.data.length);
    }
    function findMark(mark) {
      if (mark?.row) {
        const cell = root.querySelector(`tr[data-row="${CSS.escape(mark.row)}"]`)?.children[mark.index];
        if (cell && !cell.hasAttribute('tabindex')) cell.tabIndex = -1;
        return cell ?? null;
      }
      if (!mark) return null;
      const found = sameAs(mark);   // không có gì để nhận ra thì rỗng: không đoán
      if (found.length === 1) return found[0];
      // Nhiều nút giống hệt: chỉ lấy theo thứ tự khi số nút cùng dạng không đổi, khác thì không đoán.
      return found.length > 1 && found.length === mark.count && mark.nth >= 0 ? found[mark.nth] : null;
    }
    // Các hàng chuyến đang hiện của bảng: đang lọc Cần xử lý (so-khach-v7-kieu-bang-ui.js) thì bỏ hàng bị ẩn, trừ hàng đang đứng.
    const shownRows = cell => {
      const own = cell.closest('tr'), todo = cell.closest('.trip-card.is-todo');
      return [...cell.closest('table.trip-list').querySelectorAll('tr[data-row]')].filter(row => !todo || row === own || row.matches('.todo-row'));
    };
    // Enter ở ô đang sửa: xuống ô cùng cột hàng dưới. Đang lọc, hết hàng, hay vừa quay lại trả lời một giá chờ: so-khach-v7-gia-cho-ui.js.
    const goDown = cell => ctx.enterFrom(cell);
    // Lõi gọi quanh mỗi lần vẽ lại: Tab rời ô đang sửa thì tiêu điểm đã sang ô kế, lưu xong vẽ lại không để nó rơi về BODY.
    // Đang gõ trong ô thì giữ chính ô đó. Ô tìm khách và dải Làm mới được dời nguyên sang bảng mới nên để yên.
    // Ô sửa tại chỗ còn chữ chưa gửi mà bị vẽ đè thì chữ đó không được ghi: ô mới ghi "Chưa lưu …" và không nhận lại tiêu
    // điểm, kẻo phần gõ nốt mở ô mới chỉ với đuôi số rồi Enter ghi nhầm (GIA-O-01 A: gõ chữ số vào ô là mở ô).
    // Câu đó theo ô qua mọi lần vẽ sau, tới khi người dùng mở lại ô (openCell) hoặc ô đã nhận số khác (dán, phím Delete).
    let unsaved = [];   // { spot, note: thẻ mang câu, cell: ô đang có thẻ, was: số của ô lúc nhận thẻ }
    function openCell(cell) {   // ô sắp mở để gõ: bỏ câu, trả nội dung ô để lúc đóng đặt lại
      unsaved = unsaved.filter(item => { if (item.cell === cell) item.note.remove(); return item.cell !== cell; });
      return cell.innerHTML;
    }
    // Ô chọn không có defaultValue: lấy mục được chọn lúc mở. Ô một dòng tự bỏ dấu xuống dòng của ghi chú cũ, nên bỏ ở cả hai bên khi so.
    const firstValue = input => (input.matches('select') ? ([...input.options].find(item => item.defaultSelected) ?? input.options[0])?.value : input.defaultValue.replace(/[\r\n]/g, ''));
    const typedBoxes = () => [...root.querySelectorAll?.('.info-input,td.editable input,.fee-own-input,.saved-receipt-input,.month-adjustment-input input') ?? []]
      .filter(input => input.value !== firstValue(input));
    const typedText = input => (input.matches('select') ? input.selectedOptions[0]?.textContent ?? '' : input.value).trim();
    const unsentAt = (cell, text) => ({ spot: markOf(cell), note: Object.assign(document.createElement('span'),
      { className: 'cell-error unsaved', role: 'status', textContent: `Chưa lưu "${text}"` }) });
    // Ô đã đóng mà chữ chưa gửi, kể cả khi sổ vừa vẽ lại thay mất ô: ghi câu cạnh ô, không đè câu báo đang hiện. `html`: giá trị sổ đang
    // giữ, đặt vào ô trước vì sổ có thể chưa vẽ bản mới; không thì lúc vẽ câu này bị gỡ như ô vừa nhận số khác.
    function tellUnsaved(cell, text, html) {
      const item = unsentAt(cell, text), shown = findMark(item.spot);
      if (shown && !shown.querySelector('input,select')) shown.innerHTML = html;
      focusBack({ lost: [item] });
    }
    function focusMark() {
      const unsent = typedBoxes().filter(input => !input.readOnly && !input.closest('.month-adjustment-input'));   // dòng điều chỉnh không phải một ô của sổ
      const cells = unsent.map(input => input.closest('.info-edit,td.editable,td.fee,.receipt[data-pid]'));
      const lost = unsent.map((input, index) => unsentAt(cells[index], typedText(input)));
      let el = document.activeElement;
      if (!el || !root.contains(el) || el.closest('#customer-picker,#live-controls') || cells.some(cell => cell.contains(el))) return { lost };
      if (el.matches('input:not([type="checkbox"]),select,textarea')) el = el.closest('[tabindex]') ?? el;
      return { focus: markOf(el), lost };
    }
    // NHAP-LIEU-01: việc cũ xong (máy chủ vừa trả lời) thì chỉ đưa con trỏ về chỗ của nó khi con trỏ không đứng ở đâu. Người dùng đã sang ô khác thì số gõ tiếp là của
    // ô ấy. Trả false khi để yên. own: chỗ còn thuộc về việc đó, đứng ở đấy cũng như chưa đi đâu.
    function focusIfFree(el, own = null) {
      const now = document.activeElement;
      if (now && now !== document.body && now !== own) return false;
      el?.focus({ preventScroll: true });
      return true;
    }
    function focusBack({ focus, lost }) {
      const now = document.activeElement;
      if (focus && !(now && now !== document.body && root.contains(now))) {
        findMark(focus)?.focus({ preventScroll: true });
        // Đang lọc mà dòng vừa xong việc (hay vừa bỏ ghi chú) nên bị ẩn: tiêu điểm về nút lọc, không rơi về BODY.
        if (document.activeElement === document.body) root.querySelector(':is(.todo-filter,.note-filter)[aria-pressed="true"]')?.focus({ preventScroll: true });
      }
      unsaved = [...unsaved, ...lost].filter(item => {
        const cell = item.cell = findMark(item.spot);
        item.note.remove();
        if (!cell) { if (lost.includes(item)) showNotice(`${item.note.textContent}. Bấm ô để nhập lại.`); return true; }
        const number = cell.querySelector('.cell-tag') ? '' : cell.textContent;   // nhãn "Thiếu giá", "booking 45 tr" tự đổi chữ, không phải số của ô
        if (number !== (item.was ??= number)) return false;
        // Ô ngày, hình thức của phiếu hẹp: câu đứng cạnh ghi chú của chính phiếu đó.
        (cell.closest('.pay-row')?.querySelector('.pay-note') ?? cell.closest('td')).append(item.note);
        return true;
      });
    }
    root.addEventListener('keydown', event => {
      if ((event.key !== 'ArrowDown' && event.key !== 'ArrowUp') || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.target.matches('input:not([type="checkbox"]),select,textarea')) return;   // đang gõ: mũi tên thuộc ô nhập
      const td = event.target.closest('.route-cell .info-edit,table.trip-list td,td.unit-total');
      if (td && ctx.arrowFrom(td, event.key === 'ArrowDown' ? 'down' : 'up')) event.preventDefault();
    });
    // Esc đóng dòng hỏi trong bảng (hủy cấn trừ, chờ kiểm, chuyển tháng, điều chỉnh cả tháng; xóa/hủy dòng là hộp giữa màn của so-khach-v7-row-ask-ui.js) và trả tiêu điểm về
    // ô/nút đã mở nó. preventDefault để cùng lần Esc này không đóng luôn khung Lịch sử.
    root.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const ask = event.target.closest?.('.move-ask,.review-prompt,.void-prompt,.month-adjustment-input');
      if (!ask) return;
      event.preventDefault();
      if (ask.matches('.move-ask')) { ask.querySelector('.move-no').click(); return; }
      const { trip, pair, month } = ask.dataset;
      const back = ask.matches('.review-prompt') ? `.review-open[data-trip="${CSS.escape(trip)}"]`
        : ask.matches('.offset-void-prompt') ? `.row-more[data-pair="${CSS.escape(pair)}"]`
          : ask.matches('.void-prompt') ? null
            : ask.dataset.edit ? `.row-more[data-more="adjustment:${CSS.escape(ask.dataset.edit)}"]`
              : `.add-month-adjustment[data-month="${CSS.escape(month)}"]`;
      const before = ask.previousElementSibling;
      if (ask.dataset.edit) before.hidden = false;
      if (ask.matches('.review-prompt')) closeReview(); else (ask.closest('.pay-asking') ?? ask).remove();
      (back ? root.querySelector(back) : before?.querySelector('button'))?.focus();
    });
    Object.assign(ctx, { findRow, openInfoEdit, openCell, editAdjustment, markOf, findMark, writePrice, focusMark, focusBack, focusIfFree, typedBoxes, tellUnsaved });
};
