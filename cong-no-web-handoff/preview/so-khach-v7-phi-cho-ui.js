/* Sổ khách V7 bản live — phụ phí chờ xóa ở ô (PHI-ROI-O-01 sửa đổi 30/12/2026). Xóa trắng ô phí rồi rời ô chưa phải là lời đồng ý xóa: khoản còn nguyên,
 * vẫn tính vào nợ, ô hiện số cũ kèm "xóa?". Con trỏ tới ô đó thì câu hỏi mở cạnh ô, chỉ "Xóa" mới gửi lệnh.
 * File này giữ ô nào đang chờ. Câu hỏi, nút đếm và chỗ con trỏ về dùng chung với đơn giá đang chờ (so-khach-v7-gia-cho-ui.js); khoản nào sẽ mất và lệnh gửi
 * đi là của so-khach-v7-fee-ui.js (feeClear). Chữ "xóa?" do CSS vẽ, chữ trong ô vẫn đúng là số của sổ: chép, công thức, bảng PS đọc ô như thường.
 * Chờ xóa chỉ ở trong tab này: chưa phải lệnh, đóng tab là phí còn. Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).feewait = ctx => {
  'use strict';
  const { root, showNotice } = ctx;
  const waiting = new Map();   // "trip:11|4" → { target, type, seen: các khoản lúc xóa trắng, count, what }
  const idOf = cell => `${cell.dataset.feeTarget}|${cell.dataset.feeType}`;
  const cellOf = ({ target, type }) => root.querySelector(`td.fee.own[data-fee-target="${CSS.escape(target)}"][data-fee-type="${CSS.escape(type)}"]`);
  let lost = [];   // câu báo của các ô vừa thôi chờ vì sổ đổi, nói sau khi vẽ xong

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
    const clear = ctx.feeClear(item.target, item.type);
    return { clear, same: clear?.seen === item.seen };
  }
  const feeWaits = () => [...waiting.values()].map(({ target, type, count }) => ({ row: target.replace(':', '-'), type, count }));

  // Sau mỗi lần vẽ: khoản vừa bị người khác đổi, dòng thành chờ kiểm, hay cột vừa bị bỏ thì thôi chờ. Người dùng muốn xóa số cũ, không phải số mới.
  function feeWaitAfterRender() {
    for (const [id, item] of [...waiting]) {
      const clear = ctx.feeClear(item.target, item.type), cell = cellOf(item);
      const hidden = !cell && root.querySelector(`.trip-list tr[data-row="${CSS.escape(item.target.replace(':', '-'))}"]`);
      if (clear?.seen === item.seen && !hidden) { if (cell) mark(cell); continue; }
      waiting.delete(id);
      const blocked = ctx.feeTarget(item.target)?.blocked;
      if (hidden) lost.push(`Chưa xóa ${item.what}: bảng không còn cột này. Xóa ở ô Khác.`);
      else if (blocked) lost.push(`Chưa xóa ${item.what}: ${blocked}`);
      else if (clear) lost.push(`Chưa xóa ${item.what}: ô này vừa đổi. Xem lại rồi xóa lại.`);
    }
  }
  function tellLostWaits() {
    if (!lost.length) return;
    const text = lost.join(' ');
    lost = [];
    showNotice(text);
  }
  ctx.leaveChecks.push(() => waiting.size > 0);
  Object.assign(ctx, { feeHold, feeUnhold, feeWaiting, feeWaits, feeWaitAfterRender, tellLostWaits });
};
