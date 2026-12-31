/* Sổ khách V7 bản live — phụ phí chờ xóa ở ô (PHI-ROI-O-01 sửa đổi 30/12/2026). Xóa trắng ô phí rồi rời ô chưa phải là lời đồng ý xóa: khoản còn nguyên,
 * vẫn tính vào nợ, ô hiện số cũ kèm "xóa?". Con trỏ tới ô đó thì câu hỏi mở cạnh ô, chỉ "Xóa" mới gửi lệnh.
 * File này giữ ô nào đang chờ và lời hỏi (khoản nào sẽ mất). Khung câu hỏi, nút đếm và chỗ con trỏ về dùng chung với đơn giá đang chờ
 * (so-khach-v7-gia-cho-ui.js); lệnh gửi đi là của so-khach-v7-fee-ui.js. Chữ "xóa?" do CSS vẽ, chữ trong ô vẫn đúng là số của sổ: chép, công thức, bảng PS đọc ô như thường.
 * Chờ xóa chỉ ở trong tab này: chưa phải lệnh, đóng tab là phí còn. Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).feewait = ctx => {
  'use strict';
  const { root, api, model, showNotice } = ctx;
  const waiting = new Map();   // "trip:11|4" → { target, type, seen: các khoản lúc xóa trắng, count, what }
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
  // Lệnh của ô vừa vào hàng đợi: ô hiện số ngay, Thành tiền của dòng "…" tới khi máy chủ tính.
  function feeQueued(td, amount) {
    td.textContent = amount === null ? '' : model.formatVnd(amount); ctx.numberPlaced(td, amount);
    td.classList.add('is-saving');
    const total = td.closest('tr[data-row]')?.lastElementChild;
    if (total && total !== td && td.dataset.feeType !== 'domestic') { total.textContent = '…'; total.classList.add('is-saving'); }
  }

  function unmark(cell) {
    if (!cell?.classList.contains('fee-void')) return;
    cell.classList.remove('fee-void');
    cell.setAttribute('aria-label', cell.getAttribute('aria-label').replace(/, chờ xóa$/, ''));
  }
  function mark(cell) {
    if (cell.classList.contains('fee-void')) return;
    cell.classList.add('fee-void');
    cell.setAttribute('aria-label', `${cell.getAttribute('aria-label')}, chờ xóa`);
  }
  // clear: khoản đang có ở ô lúc người dùng mở nó (feeClear).
  function feeHold(cell, { seen, count, what }) {
    const { feeTarget: target, feeType: type } = cell.dataset;
    waiting.set(idOf(cell), { target, type, seen, count, what });
    mark(cell);
    ctx.waitChanged();
  }
  function feeUnhold(cell) {
    unmark(cell);
    if (waiting.delete(idOf(cell))) ctx.waitChanged();
  }
  /** Ô này đang chờ xóa thì trả câu hỏi theo sổ lúc này; null: không chờ. same: vẫn đúng các khoản người dùng đã xóa trắng. */
  function feeWaiting(cell) {
    const item = cell?.matches?.('td.fee.own') ? waiting.get(idOf(cell)) : null;
    if (!item) return null;
    const clear = feeClear(item.target, item.type);
    return { clear, same: clear?.seen === item.seen };
  }
  const feeWaits = () => [...waiting.values()].map(({ target, type, count }) => ({ row: target.replace(':', '-'), type, count }));

  // Sau mỗi lần vẽ: khoản vừa bị người khác đổi, dòng thành chờ kiểm, hay cột vừa bị bỏ thì thôi chờ. Người dùng muốn xóa số cũ, không phải số mới.
  function feeWaitAfterRender() {
    for (const [id, item] of [...waiting]) {
      const clear = feeClear(item.target, item.type), cell = cellOf(item);
      const hidden = !cell && root.querySelector(`.trip-list tr[data-row="${CSS.escape(item.target.replace(':', '-'))}"]`);
      if (clear?.seen === item.seen && !hidden) { if (cell) mark(cell); continue; }
      waiting.delete(id);
      const blocked = ctx.feeTarget(item.target)?.blocked;
      if (blocked) lost.push([item, blocked]);
      else if (!clear) continue;   // khoản đã mất rồi (xóa bằng đường khác, người khác xóa): không còn gì để báo
      else if (hidden) lost.push([item, 'bảng không còn cột này. Xóa ở ô Khác.']);
      else lost.push([item, 'ô này vừa đổi. Xem lại rồi xóa lại.']);
    }
  }
  // Vào danh sách "Chưa lưu …" như số chưa ghi được: ô khác lưu xong thì câu vẫn còn, tới khi chính ô này được ghi hay người dùng bấm ×. Phí còn tính vào nợ mà ô hết dấu chờ.
  function tellLostWaits() {
    if (!lost.length) return;
    for (const [{ target, type, what }, why] of lost) {
      const [kind, id] = target.split(':'), row = { [kind === 'trip' ? 'trip_id' : 'legacy_row_id']: Number(id) };
      const [action, fields] = type !== 'domestic' ? ['feeSet', { target: row, fee_type_id: Number(type) }] : kind === 'trip' ? ['tripDomestic', row] : ['legacyEdit', { ...row, field: 'domestic_vnd' }];
      api.lostCell(action, fields, `lệnh xóa ${what}`, why);
    }
    lost = [];
    showNotice('');
  }
  ctx.leaveChecks.push(() => waiting.size > 0);
  Object.assign(ctx, { feeClear, feeQueued, feeHold, feeUnhold, feeWaiting, feeWaits, feeWaitAfterRender, tellLostWaits });
};
