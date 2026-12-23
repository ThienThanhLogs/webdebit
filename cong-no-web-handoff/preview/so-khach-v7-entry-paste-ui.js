/* Sổ khách V7 bản live — bước "Dán nhiều phiếu thu" của hộp Ghi phiếu thu (PHIEU-WEB-01 mục 3). Hộp ở so-khach-v7-entry-ui.js giữ khung, đổi
 * bước và trả tiêu điểm; phần này giữ ô dán, bản xem trước và chuỗi ghi. Tiền tính ở model (ARCH-03). Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).paste = ctx => {
  'use strict';
  const { model, api, escape, fmt, dateText, monthKey } = ctx;

  // box: { $, isOpen, showStep, closeBox, focusOpener } của hộp. Trả { html, paint, click, input }: HTML của bước, vẽ lại bản xem trước, và
  // cú bấm, chữ gõ ở trong bước này.
  ctx.pasteStep = ({ $, isOpen, showStep, closeBox, focusOpener }) => {
    const html = `<div class="entry-paste" role="region" aria-label="Dán nhiều phiếu thu" hidden>
      <p class="entry-hint">Chép từ Sheet các cột theo thứ tự <b>Ngày thu · Số tiền · Hình thức · Ghi chú</b> (Hình thức để trống là Thu tiền; hai cột sau không bắt buộc), rồi dán vào ô dưới. Mỗi dòng một phiếu của sổ này.</p>
      <textarea class="paste-receipts" aria-label="Bảng phiếu thu dán vào" rows="6" spellcheck="false"></textarea>
      <div class="paste-preview" role="status"></div>
      <p class="cell-error paste-error" role="alert"></p>
      <div class="entry-actions"><button type="button" class="paste-back">Quay lại</button><button type="button" class="paste-save" disabled>Ghi phiếu</button></div>
    </div>`;
    // PHIEU-WEB-01 mục 3: dán nhiều phiếu vào sổ này. Đọc bảng ở model (parseReceiptPaste), xem trước từng dòng và tổng còn nợ
    // trước → sau; còn dòng lỗi thì không ghi. Ghi bằng chuỗi lệnh của sổ (api.submitSeries, như dán cột giá): mỗi phiếu một lệnh
    // record_receipt, lệnh sau dùng phiên bản lệnh trước; lỗi thì dừng, các dòng chưa ghi ở lại trong ô; mất mạng thì Thử lại ở
    // khung (hay ở đầu sổ) gửi lại đúng lệnh đó (không ghi hai lần).
    let pasteBusy = false;
    // Xác nhận theo số dòng của bảng đang dán: số nghi nhầm đơn vị đã kiểm (`pasteOk`), dòng có thể đã ghi mà người vẫn muốn ghi
    // (`pasteDup`). Dán lại hay sửa ô thì xóa, hỏi lại từ đầu.
    const pasteOk = new Set(), pasteDup = new Set();
    function pastePlan() {
      const plan = model.parseReceiptPaste($('.paste-receipts').value, ctx.todayIso(), { receipts: ctx.snapshot?.receipts ?? [] });
      // Dòng có thể đã ghi: mặc định không ghi (người bấm "Vẫn ghi" mới ghi). Số nghi nhầm đơn vị: phải bấm "Đúng số này".
      plan.send = plan.rows.filter(row => !row.duplicate || pasteDup.has(row.line));
      plan.unchecked = plan.send.filter(row => row.doubt && !pasteOk.has(row.line));
      return plan;
    }
    function pasteRow(row) {
      const marks = [
        row.duplicate ? `<label class="paste-flag"><input type="checkbox" class="paste-dup" data-line="${row.line}"${pasteDup.has(row.line) ? ' checked' : ''}> Vẫn ghi: ${row.duplicate.line
          ? `giống dòng ${row.duplicate.line} trong bảng này (cùng số tiền, ghi chú, ngày gần nhau)`
          : `có thể đã ghi rồi (${escape(row.duplicate.pid ?? 'phiếu')} cùng số tiền, ngày ${escape(dateText(row.duplicate.date))})`}</label>` : '',
        row.doubt && (!row.duplicate || pasteDup.has(row.line)) ? `<label class="paste-flag"><input type="checkbox" class="paste-ok" data-line="${row.line}"${pasteOk.has(row.line) ? ' checked' : ''}> Đúng số này. ${escape(row.doubtText)}</label>` : '',
      ].filter(Boolean).join('');
      const skipped = row.duplicate && !pasteDup.has(row.line);
      // Ngày bằng chữ cạnh ngày số (review #676 lần 2): bảng ghi tháng/ngày mà cả hai phần ≤ 12 máy không nhận ra, người nhìn chữ thì thấy.
      const day = `${Number(row.date.slice(8))} tháng ${Number(row.date.slice(5, 7))}`;
      return `<li${skipped ? ' class="paste-skip"' : ''}>Dòng ${row.line}: ${escape(dateText(row.date))} <span class="paste-day">(${day})</span>${row.maybeSwapped ? ' <b class="paste-date-mark">(kiểm ngày/tháng)</b>' : ''} · <b>${fmt(row.amountVnd.toString())} đ</b> · ${escape(CongNoFormat.methodLabel(row.method))}${row.reference ? ` · ${escape(row.reference)}` : ''}${skipped ? ' · <b>không ghi</b>' : ''}${marks}</li>`;
    }
    function paintPaste() {
      const plan = pastePlan(), box = $('.paste-preview'), save = $('.paste-save');
      $('.paste-error').textContent = '';
      if (!$('.paste-receipts').value.trim()) { box.innerHTML = ''; save.disabled = true; save.textContent = 'Ghi phiếu'; return; }
      const total = plan.send.reduce((sum, row) => sum + row.amountVnd, 0n);
      const money = model.planReceiptPreview(ctx.snapshot.total_outstanding_vnd, total.toString());
      // Cảnh báo ngày chỉ hiện khi bảng có dấu hiệu tháng/ngày; không có thì bỏ dấu "(kiểm ngày/tháng)" ở từng dòng cho đỡ rối.
      const swapped = plan.warnings.some(text => text.includes('tháng/ngày'));
      for (const row of plan.rows) row.maybeSwapped &&= swapped;
      box.innerHTML = (plan.errors.length ? `<ul class="paste-errors">${plan.errors.map(text => `<li>${escape(text)}</li>`).join('')}</ul><p class="entry-note">Sửa các dòng lỗi trên Sheet rồi chép, dán lại. Còn dòng lỗi thì chưa ghi phiếu nào.</p>` : '')
        + plan.warnings.map(text => `<p class="entry-note paste-warn">${escape(text)}</p>`).join('')
        + (plan.rows.length ? `<p class="paste-sum">${plan.send.length} phiếu, tổng <b>${fmt(total.toString())} đ</b>. Tổng còn nợ: ${CongNoFormat.money(money.beforeVnd, { unit: true })} → <b>${CongNoFormat.money(money.afterVnd, { unit: true })}</b>.</p><ol class="paste-rows">${plan.rows.map(pasteRow).join('')}</ol>` : '')
        + (plan.unchecked.length ? `<p class="entry-note">Bấm "Đúng số này" ở dòng ${plan.unchecked.map(row => row.line).join(', ')} rồi mới ghi được.`
          + (plan.unchecked.length > 1 ? ' <button type="button" class="paste-ok-all">Đúng cả bảng</button>' : '') + '</p>' : '');
      // Khóa bản xem trước: lúc bấm Ghi, danh sách và sổ phải đúng như bản người đang nhìn (review #676 lần 2).
      pasteShown = { sig: pasteSig(plan), version: ctx.snapshot?.version ?? null };
      save.disabled = Boolean(plan.errors.length) || !plan.send.length || Boolean(plan.unchecked.length) || pasteBusy;
      save.textContent = plan.send.length ? `Ghi ${plan.send.length} phiếu` : 'Ghi phiếu';
    }
    let pasteShown = null;
    const pasteSig = plan => JSON.stringify(plan.send.map(row => [row.line, row.date, row.method, row.amountVnd.toString(), row.reference]));
    async function savePaste() {
      if (pasteBusy) return;
      const plan = pastePlan();
      if (plan.errors.length || !plan.send.length || plan.unchecked.length) return;
      if (!pasteShown || pasteShown.sig !== pasteSig(plan) || pasteShown.version !== (ctx.snapshot?.version ?? null)) {
        // Sổ hay bảng đổi sau bản xem trước: không ghi theo danh sách khác cái người đã đọc. Vẽ lại bản xem trước, người bấm lại.
        paintPaste();
        $('.paste-error').textContent = 'Sổ vừa thay đổi sau bản xem trước. Xem lại danh sách và số trước → sau rồi bấm Ghi lần nữa.';
        return;
      }
      if (api.hasPending()) { $('.paste-error').textContent = 'Còn thao tác khác chưa xong hoặc chưa rõ đã lưu. Xong việc đó (nút Thử lại ở đầu sổ) rồi bấm Ghi.'; return; }
      const lines = $('.paste-receipts').value.replace(/\r\n?/g, '\n').split('\n');
      pasteBusy = true;
      $('.paste-save').disabled = true;
      let outcome;
      try {
        outcome = await api.submitSeries('receipt', plan.send.map(row => ({ date: row.date, method: row.method, amount_vnd: row.amountVnd.toString(),
          ...(row.reference ? { reference: row.reference } : {}) })), 'phiếu');
      } catch (error) { $('.paste-error').textContent = error.message; $('.paste-save').disabled = false; return; }
      finally { pasteBusy = false; }
      pasteOk.clear(); pasteDup.clear();
      settlePaste(outcome, plan.send, lines);
    }
    // Kết quả chuỗi ghi: xong thì đóng khung; bị từ chối thì để lại dòng chưa ghi; chưa rõ thì xóa ô dán (chuỗi còn giữ ở sổ) và
    // cho Thử lại ngay trong khung: gửi lại đúng lệnh chưa rõ rồi ghi nốt các dòng sau, không ghi hai lần.
    function settlePaste(outcome, rows, lines) {
      if (outcome?.status === 'saved') {
        $('.paste-receipts').value = '';
        paintPaste();
        showStep('form');
        if (!isOpen()) return;   // đã đóng hộp đi làm việc khác, như một phiếu (done)
        closeBox();
        ctx.showMonth(monthKey(rows[rows.length - 1].date));
        focusOpener();
        return;
      }
      if (outcome?.status === 'stopped') {
        // Dòng đã ghi rời khỏi ô; dòng lỗi và các dòng sau ở lại để sửa rồi ghi tiếp (không ghi lại dòng đã lưu).
        const failed = rows[outcome.done];
        $('.paste-receipts').value = lines ? rows.slice(outcome.done).map(row => lines[row.line - 1]).join('\n') : '';
        paintPaste();
        $('.paste-error').textContent = `Đã ghi ${outcome.done}/${outcome.total} phiếu. Dòng ${failed.line} (${dateText(failed.date)}, ${fmt(failed.amountVnd.toString())} đ) không ghi được: ${String(outcome.result?.message || 'máy chủ từ chối').replace(/\.$/, '')}.${lines ? ' Các dòng chưa ghi còn trong ô.' : ' Dán lại từ dòng này.'}`;
        $('.paste-receipts').focus();
        return;
      }
      pasteRetry = rows;
      $('.paste-receipts').value = '';
      paintPaste();
      $('.paste-error').innerHTML = `Đã ghi ${outcome?.done ?? 0}/${rows.length} phiếu; phiếu tiếp theo chưa rõ đã lưu (mất kết nối). Bấm Thử lại: máy ghi nốt các dòng còn lại, không ghi hai lần. Đừng dán lại. <button type="button" class="paste-retry">Thử lại</button>`;
      $('.paste-retry').focus();
    }
    let pasteRetry = null;   // các dòng của chuỗi chưa rõ, để báo kết quả sau Thử lại
    async function retryPaste() {
      if (!pasteRetry || pasteBusy) return;
      const rows = pasteRetry;
      pasteBusy = true;
      $('.paste-retry').disabled = true;
      try { await api.retry(); } catch (error) {
        // Thử lại lỗi (lệnh khác đang chạy, mất mạng nữa): giữ nút Thử lại, chuỗi vẫn chưa rõ.
        $('.paste-error').innerHTML = `${escape(error.message)} Phiếu tiếp theo vẫn chưa rõ đã lưu. <button type="button" class="paste-retry">Thử lại</button>`;
        return;
      } finally { pasteBusy = false; }
      if (api.lastOutcome()?.status === 'unknown') {
        $('.paste-error').innerHTML = 'Vẫn chưa rõ phiếu đã lưu chưa (mất kết nối). Bấm Thử lại lần nữa: phiếu không bị ghi hai lần. <button type="button" class="paste-retry">Thử lại</button>';
        $('.paste-retry').focus();
        return;
      }
      pasteRetry = null;
      settlePaste(api.lastOutcome(), rows, null);
    }
    async function click(button) {
      if (button.matches('.paste-back')) { showStep('form'); $('.entry-more>summary').focus(); }
      else if (button.matches('.paste-save')) await savePaste();
      else if (button.matches('.paste-ok-all')) { for (const row of pastePlan().unchecked) pasteOk.add(row.line); paintPaste(); $('.paste-save').focus(); }
      else if (button.matches('.paste-retry')) await retryPaste();
    }
    function input(target) {
      if (target.matches('.paste-receipts')) { pasteOk.clear(); pasteDup.clear(); paintPaste(); return; }
      if (!target.matches('.paste-ok,.paste-dup')) return;
      const set = target.matches('.paste-ok') ? pasteOk : pasteDup, line = Number(target.dataset.line);
      if (target.checked) set.add(line); else set.delete(line);
      paintPaste();
      $(`.${target.className}[data-line="${line}"]`)?.focus();
    }
    return { html, paint: paintPaste, click, input };
  };
};
