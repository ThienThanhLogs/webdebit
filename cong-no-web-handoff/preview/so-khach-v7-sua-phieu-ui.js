/* Sổ khách V7 bản live — sửa tại ô của khối phiếu thu (PHIEU-ROI-O-01): ngày, hình thức, ghi chú của phiếu và ngày của khoản cấn trừ.
 * Enter, Tab hay rời ô là lưu, Esc trả lại, như ô Đơn giá. Sang cửa sổ khác không phải rời ô: chữ gõ dở ở lại trong ô.
 * Cùng tháng thì ô hiện ngay, lệnh ghi nền (NHAP-NHANH-01). Ngày sang tháng khác thì hỏi trước, rồi chờ máy chủ như ngày chuyến.
 * Hủy phiếu ở nút ⋯ cuối dòng (NUT-XOA-DONG-02). Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).paycell = ctx => {
  'use strict';
  const { root, model, api, live, escape, dateText, dayHtml, monthKey, monthLabel, methods, spanOf, showNotice } = ctx;
  const { receiptNote, receiptReference, methodLabel } = CongNoFormat;

  const dayOf = text => { try { return model.parseCellEdit('event_date', text, null); } catch { return ''; } };
  function readDay(text) {
    const day = dayOf(text);
    if (!day) throw Error(model.offsetErrorMessage('INVALID_DATE'));
    if (day > ctx.todayIso()) throw Error(model.offsetErrorMessage('FUTURE_DATE'));
    return day;
  }
  const boxHtml = (field, value) => (field === 'method'
    ? `<select class="saved-receipt-input" aria-label="Sửa hình thức">${methods.map(method => `<option value="${method}"${method === value ? ' selected' : ''}>${methodLabel(method)}</option>`).join('')}</select>`
    : `<input class="saved-receipt-input" aria-label="${field === 'date' ? 'Sửa ngày thu' : 'Sửa ghi chú'}" value="${escape(value)}"${field === 'date' ? ' inputmode="numeric"' : ' maxlength="500"'}>`)
    + '<span class="cell-error receipt-date-error" role="status"></span>';

  function openReceiptCell(cell) {
    const { pid, field, pair, other } = cell.dataset;
    const saved = () => ctx.snapshot.receipts?.find(item => item.pid === pid);
    const original = ctx.openCell(cell), dayText = cell.textContent;
    const old = field === 'date' ? dayOf(dayText) : saved()?.[field] ?? '';
    cell.innerHTML = boxHtml(field, field === 'date' ? dayText : field === 'method' ? old : receiptNote(old).text);
    const input = cell.querySelector('.saved-receipt-input'), error = cell.querySelector('.cell-error'), start = input.value;
    input.focus();
    if (field === 'date') input.select();
    const what = `${pair ? 'khoản cấn trừ' : 'phiếu'} ${cell.closest('tr').querySelector('.receipt-sum').textContent.replace(/^[-−]/, '')} đ`;
    // Lệnh ghi nền bị từ chối thì ô đã đóng: câu báo nói lại đúng chữ vừa gõ để người dùng gõ lại được.
    const label = () => (field === 'date' ? `ngày ${input.value.trim()} của ${what}`
      : field === 'method' ? `hình thức ${methodLabel(input.value)} của ${what}` : `ghi chú "${input.value.trim()}" của ${what}`);
    let state = 'editing';   // 'asking': đang hỏi đổi tháng · 'saving': chờ tới lượt gửi · 'sent': đã gửi, chờ kết quả · 'done': ô đã đóng
    let ask = null;
    const rowNow = () => [...ctx.snapshot?.receipts ?? [], ...ctx.snapshot?.outgoing_offsets ?? []].find(item => item.pid === pid);
    // Ô ngày đi qua được lượt vẽ lại, nên người khác có thể đã đổi ngày này sau lúc mở ô: hiện ngày trong sổ. Lần mở sau lấy chữ của ô làm ngày cũ,
    // để lại ngày lúc mở thì sửa tiếp là ghi đè ngày của họ.
    const close = () => {
      const now = field === 'date' && rowNow()?.date;
      state = 'done'; ask?.remove(); ask = null; cell.innerHTML = now && now !== old ? dayHtml(dateText(now)) : original;
    };
    function show(value) {   // đóng ô với giá trị mới; sổ vẽ lại sau đó lấy từ bản đã vá hay bản đọc lại
      close();
      if (field === 'date') cell.innerHTML = dayHtml(dateText(value));
      else if (field === 'method') cell.querySelector('.pay-tag').textContent = methodLabel(value);
      else {
        const text = receiptNote(value, saved()?.date).label;
        cell.textContent = text;
        cell.classList.toggle('empty', !text);
      }
      cell.classList.add('is-saving');
    }

    function save(enter = false) {
      if (state !== 'editing') return;
      if (input.value.trim() === start.trim()) { close(); return; }
      error.textContent = '';
      let value;
      try { value = field === 'date' ? readDay(input.value) : field === 'method' ? input.value : receiptReference(old, input.value); }
      catch (problem) { error.textContent = problem.message; return; }
      if (value === old) { close(); return; }
      if (field === 'date' && monthKey(value) !== monthKey(old)) { askMonth(value, enter); return; }
      if (pair) { api.track(saveAndWait(value)); return; }
      // Vá đúng phiếu này. Ngày tới đây vẫn trong tháng cũ nên tiền từng tháng không đổi.
      const patch = data => ({ ...data, receipts: data.receipts.map(row => (row.pid === pid ? { ...row, [field]: value || null } : row)) });
      let done;
      try { done = api.quick('receiptMeta', { pid, [field]: value }, { patch, label: label() }); }
      catch (problem) { error.textContent = problem.message; return; }   // chỉ báo tại ô: vẽ lại băng đầu sổ lúc này là mất cú bấm Thử lại
      show(value);
      done.then(outcome => { if (outcome?.status === 'saved' && outcome.result?.duplicate_reference) showNotice('Đã lưu. Ghi chú trùng với phiếu khác trong sổ.'); });
    }

    // Phiếu nằm ở tháng của ngày thu (DA-THU-01), nên gõ nhầm tháng là tiền sang tháng khác. Hỏi, không chặn. Lưu bằng Enter thì tiêu điểm ở nút giữ
    // nguyên; rời ô bằng Tab hay chuột thì con trỏ đã ở ô khác, để yên đó: số gõ tiếp là của ô ấy.
    function askMonth(value, enter) {
      state = 'asking';
      const asked = api.refusals();
      const to = `tháng ${monthLabel(monthKey(value))}`, list = cell.closest('tbody');
      list.insertAdjacentHTML('afterend', `<tbody class="pay-asking"><tr class="move-ask"><td colspan="${spanOf(cell.closest('tr'))}">`
        + `<span role="alert">Ngày ${escape(dateText(value))} thuộc ${to}. Chuyển ${escape(what)} sang ${to}${pair ? ' ở cả hai sổ' : ''}?</span> `
        + `<button type="button" class="move-no">Giữ ngày cũ (${escape(start)})</button> <button type="button" class="move-yes" tabindex="-1">Chuyển sang ${to}</button></td></tr></tbody>`);
      ask = Object.assign(list.nextElementSibling, { askedCell: cell });   // sổ vẽ lại thì dời cả ô lẫn câu hỏi sang bảng mới
      const no = ask.querySelector('.move-no');
      // Dải này hiện ngay dưới con trỏ khi rời ô bằng chuột: bấm lại chỗ cũ không phải câu trả lời, như câu hỏi về giá.
      window.SoKhachV7AskPrice.answers(ask, { no, yes: ask.querySelector('.move-yes'),
        back: again => { if (again || state !== 'asking') return; close(); cell.focus(); },
        agree: () => { ask.remove(); ask = null; api.track(saveAndWait(value, asked)); } });
      if (enter) no.focus();
    }

    // Lệnh chờ máy chủ: sang tháng khác (dời dòng, đổi tiền tháng) và ngày cấn trừ (ghi cả hai sổ). Ô giữ chữ đã gõ tới khi có kết quả.
    // asked: số lệnh đã bị từ chối lúc mở câu hỏi. Còn lệnh đang ghi thì đếm từ lúc đó, vì người dùng chưa kịp thấy câu từ chối.
    async function saveAndWait(value, asked = api.refusals()) {
      state = 'saving'; input.readOnly = true;
      const seen = api.saving() ? asked : api.refusals();
      const refused = message => {
        if (!input.isConnected) { showNotice(`Chưa lưu ${label()}: ${message}`); return; }
        state = 'editing'; input.readOnly = false; error.textContent = message;
        if (document.activeElement === document.body) input.focus();   // đang gõ ở ô khác thì không giành tiêu điểm
      };
      let key;
      try {
        const theirs = pair ? await api.readOther(other) : null;   // phiên bản sổ bên kia đọc ngay trước khi ghi
        const agreed = await api.afterQueue(seen);
        if (state !== 'saving') return;   // Esc trong lúc chờ: chưa gửi gì
        const now = rowNow();
        // Ô sửa trước đó vừa bị từ chối: lời đồng ý là cho sổ lúc chưa đọc lại, nên thôi. Câu từ chối ở lại, phiếu này ghi "Chưa lưu …".
        // Đếm số lần từ chối, không đọc `lastOutcome`: ô gõ sau đó lưu được thì kết quả cuối là "đã lưu".
        if (now && !agreed) {
          close(); ctx.tellUnsaved(cell, input.value.trim(), dayHtml(dateText(now.date)));
          return;
        }
        // Người khác vừa đổi chính ngày này (hay hủy khoản này) trong lúc đang hỏi: không ghi đè.
        if (now?.date !== old) { showNotice(`Chưa lưu ${label()}: ${live.stale}`); close(); return; }
        const sending = pair ? api.submitOffset('offsetDate', { other_version: theirs.version, offset_pair_id: pair, date: value })
          : api.submit('receiptMeta', { pid, date: value });
        key = api.pendingKey();
        state = 'sent';   // từ đây Esc không rút lại được nữa
        await sending;
      } catch (problem) { refused(CongNoNet.messageOf(problem)); return; }
      // Hỏi theo khóa của lệnh này: `lastOutcome` là của lệnh cuối, ô khác có thể vừa đổi nó.
      // Chưa có kết quả là mất mạng: ô vẫn khóa tới khi Thử lại cho biết.
      const known = api.outcomeOf(key);
      if (known) finish(known); else api.afterRetry(key).then(finish);

      function finish({ status, result }) {
        if (status === 'error') {
          refused(pair ? model.offsetErrorMessage(result?.error, result) : result?.message ?? 'Không lưu được thao tác.');
        } else if (status === 'stale') { showNotice(`Chưa lưu ${label()}: ${live.stale}`); if (input.isConnected) close(); }
        else {
          if (input.isConnected) {
            const held = document.activeElement === input;
            show(value);
            if (held) cell.focus();
          }
          showNotice(pair ? `Đã đổi ngày cấn trừ ${pid} sang ${dateText(value)} ở cả hai sổ.` : `Đã chuyển ${what} sang tháng ${monthLabel(monthKey(value))}.`);
        }
      }
    }

    input.addEventListener('keydown', event => {
      if (event.key !== 'Escape' && event.key !== 'Enter') return;
      event.preventDefault(); event.stopPropagation();
      // Lệnh đã đi mà đóng ô với ngày cũ là giấu một lần chuyển tiền: ô ở lại tới khi có kết quả.
      if (event.key !== 'Escape') save(true); else if (state === 'sent') error.textContent = live.sent; else close();
      if (state === 'done') cell.focus();
    });
    input.addEventListener('blur', () => { if (document.hasFocus()) save(); });
    // Quay lại ô khi đang hỏi là sửa tiếp: bỏ câu hỏi của ngày cũ.
    input.addEventListener('focus', () => { if (state === 'asking') { ask.remove(); ask = null; state = 'editing'; } });
  }

  root.addEventListener('click', event => {
    const cell = event.target.closest('small.receipt-ref') ?? event.target.closest('td.receipt[data-pid]');
    if (cell && !cell.classList.contains('voided') && !cell.classList.contains('voided-method') && !cell.querySelector('input,select')) openReceiptCell(cell);
  });
};
