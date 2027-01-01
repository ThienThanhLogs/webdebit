/* Sổ khách V7 bản live — phụ phí chờ trả lời ở ô (PHI-ROI-O-01 sửa đổi 30/12 và 31/12/2026). Hai loại chờ, cả hai chưa gửi gì, sổ và nợ còn nguyên:
 * - chờ xóa: xóa trắng ô phí rồi rời ô. Ô hiện số cũ kèm "xóa?", chỉ "Xóa" mới gửi lệnh.
 * - số chưa ghi: gõ số ở dòng sổ gốc có Thành tiền khác đơn giá + phụ phí, ghi vào là Thành tiền tính lại. Ô hiện "800.000 ?", chỉ "Đồng ý" mới gửi lệnh.
 * Con trỏ tới ô đó thì câu hỏi mở cạnh ô. File này giữ ô nào đang chờ và lời hỏi. Khung câu hỏi, nút đếm và chỗ con trỏ về dùng chung với đơn giá đang chờ
 * (so-khach-v7-gia-cho-ui.js); lệnh gửi đi là của so-khach-v7-fee-ui.js. Chữ "xóa?" do CSS vẽ, chữ trong ô vẫn đúng là số của sổ; ô có số chưa ghi thì
 * chữ trong ô là số vừa gõ, nơi cần số của sổ hỏi ctx.heldText.
 * Chờ chỉ ở trong tab này: chưa phải lệnh, đóng tab là sổ như cũ. Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).feewait = ctx => {
  'use strict';
  const { root, api, model, showNotice } = ctx;
  const waiting = new Map();   // "trip:11|4" → { target, type, seen: các khoản lúc gõ, count, what, amount: số vừa gõ, null là chờ xóa; html, label: ô theo sổ, để trả lại khi thôi chờ }
  const idOf = cell => `${cell.dataset.feeTarget}|${cell.dataset.feeType}`;
  const cellOf = ({ target, type }) => root.querySelector(`td.fee.own[data-fee-target="${CSS.escape(target)}"][data-fee-type="${CSS.escape(type)}"]`);
  let lost = [];   // [ô, lý do] vừa thôi chờ vì sổ đổi, nói sau khi vẽ xong

  // Số ở một ô cột riêng đang gộp những khoản nào, câu hỏi trước khi xóa và lệnh xóa; null khi ô trống hay dòng không nhận phụ phí. type "domestic": Nội địa.
  function feeClear(target, type) {
    const info = ctx.feeTarget(target);
    if (!info || info.blocked) return null;
    const domestic = type === 'domestic', typeId = Number(type), name = domestic ? model.PART_NAMES.domestic : ctx.feeTypeName(typeId);
    const part = domestic ? model.priceParts(info.row).domestic : null;
    const amounts = domestic ? [part].filter(value => value !== null) : info.lines.filter(line => Number(line.fee_type_id) === typeId).map(line => BigInt(line.amount_vnd));
    if (!amounts.length) return null;
    const several = amounts.length > 1, total = CongNoFormat.money(amounts.reduce((sum, value) => sum + value, 0n), { unit: true });
    // Dòng sổ gốc có Thành tiền khác đơn giá + phụ phí: xóa là tính lại Thành tiền, nên nêu trước → sau.
    const recount = !domestic && info.countedDiffers ? model.recountPreview(info.counted, info.unitPrice, ctx.feeLinesAhead(info), { set: { typeId, amountVnd: null } }) : null;
    return { count: amounts.length, seen: amounts.join('|'), what: `${name} của ${info.what}`,
      text: several ? `Xóa ${amounts.length} khoản ${name}, tổng ${total}?` : `Xóa ${name} ${total}?`,
      more: [several ? amounts.map(value => model.formatVnd(value)).join(' và ') : '',
        recount ? `Thành tiền ${model.formatVnd(recount.beforeVnd)} → ${model.formatVnd(recount.afterVnd)}` : ''].filter(Boolean).join(' · '),
      send: () => ctx.feeSend(info, type, null) };
  }
  // Như feeClear, cho một số vừa gõ mà ghi vào là Thành tiền của dòng tính lại: Thành tiền trước → sau, rồi phí trước → sau và chênh của sổ cũ.
  // Dòng còn khoản khác đang lưu hay đợi gửi thì bỏ phần chênh: lúc đó không tách đúng được (feeSetPreview).
  function feeAsk(target, type, amount) {
    const info = ctx.feeTarget(target), typeId = Number(type);
    if (!info || info.blocked) return null;
    const name = ctx.feeTypeName(typeId), now = info.lines.filter(line => Number(line.fee_type_id) === typeId).map(line => BigInt(line.amount_vnd)), signed = value => CongNoFormat.money(value, { sign: true });
    const ahead = ctx.feeLinesAhead(info), saving = info.row.saving === true || ahead !== info.lines;   // không có việc nào đợi thì feeLinesAhead trả chính info.lines
    const { beforeVnd, afterVnd, deltaVnd, oldVnd, gapVnd } = model.feeSetPreview(info.counted, info.unitPrice, info.lines, ahead, { typeId, amountVnd: amount }, saving);
    return { count: now.length, seen: now.join('|'), what: `${name} ${model.formatVnd(amount)} của ${info.what}`,
      text: `Thành tiền ${deltaVnd ? `${model.formatVnd(beforeVnd)} → ${model.formatVnd(afterVnd)}` : `vẫn ${model.formatVnd(beforeVnd)}`}?`,
      more: [now.length ? `${name} ${model.formatVnd(oldVnd)} → ${model.formatVnd(amount)}` : `${name} ${signed(amount)}`,
        gapVnd ? `chênh của sổ cũ ${signed(gapVnd)}` : '', info.row.vat_vnd == null ? '' : 'chưa gồm VAT'].filter(Boolean).join(' · '),
      send: () => ctx.feeSend(info, type, amount) };
  }
  const questionOf = ({ target, type, amount }) => (amount === null ? feeClear(target, type) : feeAsk(target, type, amount));
  // Lệnh của ô vừa vào hàng đợi: ô hiện số ngay, Thành tiền của dòng "…" tới khi máy chủ tính.
  function feeQueued(td, amount) {
    td.textContent = amount === null ? '' : model.formatVnd(amount); ctx.numberPlaced(td, amount);
    td.classList.add('is-saving');
    const total = td.closest('tr[data-row]')?.lastElementChild;
    if (total && total !== td && td.dataset.feeType !== 'domestic') { total.textContent = '…'; total.classList.add('is-saving'); }
  }

  function unmark(cell, item) {
    if (cell?.classList.contains('fee-held')) {
      cell.classList.remove('fee-held');
      cell.innerHTML = item.html; cell.setAttribute('aria-label', item.label);
    }
    if (!cell?.classList.contains('fee-void')) return;
    cell.classList.remove('fee-void');
    cell.setAttribute('aria-label', cell.getAttribute('aria-label').replace(/, chờ xóa$/, ''));
  }
  function mark(cell, item) {
    if (cell.matches('.fee-void,.fee-held')) return;
    if (item.amount !== null) {
      item.html = cell.innerHTML; item.label = cell.getAttribute('aria-label');
      cell.classList.add('fee-held');
      cell.innerHTML = `${model.formatVnd(item.amount)}<i class="odd-q" aria-hidden="true">?</i>`;
      cell.setAttribute('aria-label', `${item.label}, đã gõ ${model.formatVnd(item.amount)}, chưa ghi`);
      return;
    }
    cell.classList.add('fee-void');
    cell.setAttribute('aria-label', `${cell.getAttribute('aria-label')}, chờ xóa`);
  }
  // had: khoản đang có ở ô lúc người dùng mở nó (feeClear, feeAsk). amount: số vừa gõ, null là xóa trắng.
  function feeHold(cell, { seen, count, what }, amount = null) {
    const { feeTarget: target, feeType: type } = cell.dataset, item = { target, type, seen, count, what, amount };
    feeUnhold(cell);   // gõ lại một ô đang chờ: trả ô theo sổ trước, để nhớ đúng nội dung của sổ
    waiting.set(idOf(cell), item);
    if (amount !== null) ctx.numberPlaced(cell, amount);
    mark(cell, item);
    if (amount !== null) { ctx.fitWaits(); ctx.paintSoon(); }   // nới cột tại chỗ cho vừa số kèm dấu hỏi; vẽ lại phải đợi người dùng gõ xong ô khác
    ctx.waitChanged();
  }
  function feeUnhold(cell) {
    const item = waiting.get(idOf(cell));
    unmark(cell, item);
    if (!waiting.delete(idOf(cell))) return;
    if (item.amount !== null) ctx.paintSoon();
    ctx.waitChanged();
  }
  /** Ô này đang chờ thì trả câu hỏi theo sổ lúc này; null: không chờ. same: ô vẫn đúng các khoản lúc người dùng gõ. amount: số vừa gõ, null là chờ xóa. */
  function feeWaiting(cell) {
    const item = cell?.matches?.('td.fee.own') ? waiting.get(idOf(cell)) : null;
    if (!item) return null;
    const clear = questionOf(item);
    return { clear, same: clear?.seen === item.seen, amount: item.amount };
  }
  const feeWaits = () => ctx.loiPhiCho?.() ?? [...waiting.values()].map(({ target, type, count, amount }) => ({ row: target.replace(':', '-'), type, count, amount }));

  // Sau mỗi lần vẽ: khoản vừa bị người khác đổi, dòng thành chờ kiểm, hay cột vừa bị bỏ thì thôi chờ. Người dùng trả lời cho số cũ, không phải số mới.
  function feeWaitAfterRender() {
    for (const [id, item] of [...waiting]) {
      const clear = questionOf(item), cell = cellOf(item), typed = item.amount !== null, info = ctx.feeTarget(item.target), gone = !info || info.row.current?.deleted === true;
      const hidden = !cell && root.querySelector(`.trip-list tr[data-row="${CSS.escape(item.target.replace(':', '-'))}"]`);
      if (clear?.seen === item.seen && !hidden && !gone) { if (cell) mark(cell, item); continue; }
      waiting.delete(id);
      if (typed && clear?.seen === String(item.amount)) continue;   // sổ vừa có đúng số đó
      if (gone) { if (typed) lost.push([item, 'dòng này không còn trong sổ.']); }
      else if (info.blocked) lost.push([item, info.blocked]);
      else if (!clear) continue;   // khoản đã mất rồi (xóa bằng đường khác, người khác xóa): không còn gì để báo
      else if (hidden) lost.push([item, `bảng không còn cột này. ${typed ? 'Gõ' : 'Xóa'} ở ô Khác.`]);
      else lost.push([item, changedWhy(clear.seen, typed)]);
    }
  }
  // Người khác vừa đổi đúng ô đang chờ: nói ô đang có gì (số vừa gõ), hay bảo xem lại rồi xóa lại (lệnh xóa).
  const changedWhy = (seen, typed) => (typed
    ? `ô này vừa đổi thành ${seen.split('|').filter(Boolean).map(value => model.formatVnd(BigInt(value))).join(' và ') || 'trống'}. Xem lại rồi gõ lại.`
    : 'ô này vừa đổi. Xem lại rồi xóa lại.');
  // Như câu trên cho đường nhập mới, khi lõi đã bỏ khoản chờ. target: 'trip:11' | 'legacy:2'. amount: số vừa gõ, null là lệnh xóa.
  function feeChanged(target, type, amount) {
    const info = ctx.feeTarget(target);
    if (!info) return;
    const name = type === 'domestic' ? model.PART_NAMES.domestic : ctx.feeTypeName(Number(type));
    const what = amount === null ? `${name} của ${info.what}` : `${name} ${model.formatVnd(amount)} của ${info.what}`;
    lost.push([{ target, type, what, amount }, changedWhy(feeClear(target, type)?.seen ?? '', amount !== null)]);
    tellLostWaits();
  }
  // Vào danh sách "Chưa lưu …" như số chưa ghi được: ô khác lưu xong thì câu vẫn còn, tới khi chính ô này được ghi hay người dùng bấm ×. Phí còn tính vào nợ mà ô hết dấu chờ.
  function tellLostWaits() {
    if (!lost.length) return;
    for (const [{ target, type, what, amount }, why] of lost) {
      const [kind, id] = target.split(':'), row = { [kind === 'trip' ? 'trip_id' : 'legacy_row_id']: Number(id) };
      const [action, fields] = type !== 'domestic' ? ['feeSet', { target: row, fee_type_id: Number(type) }] : kind === 'trip' ? ['tripDomestic', row] : ['legacyEdit', { ...row, field: 'domestic_vnd' }];
      api.lostCell(action, fields, amount === null ? `lệnh xóa ${what}` : what, why);
    }
    lost = [];
    showNotice('');
  }
  // Đường nhập mới giữ số chờ ở lõi: cột vừa bị bỏ thì báo bằng cùng câu và cùng danh sách "Chưa lưu …".
  function feeLost(target, type, amount) {
    const what = questionOf({ target, type, amount })?.what;
    if (!what) return;
    lost.push([{ target, type, what, amount }, `bảng không còn cột này. ${amount === null ? 'Xóa' : 'Gõ'} ở ô Khác.`]);
    tellLostWaits();
  }
  ctx.leaveChecks.push(() => waiting.size > 0);
  Object.assign(ctx, { feeClear, feeAsk, feeQueued, feeHold, feeUnhold, feeWaiting, feeWaits, feeWaitAfterRender, tellLostWaits, feeLost, feeChanged });
};
