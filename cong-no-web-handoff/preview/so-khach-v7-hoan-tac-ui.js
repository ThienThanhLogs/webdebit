/* Sổ khách V7 bản live — chuyến vừa đổi ngày sang tháng khác: nút Xem, Hoàn tác ở dòng mờ của tháng cũ.
 * Dòng mờ do so-khach-v7-month-ui.js vẽ (ghostRows); so-khach-v7-edit-ui.js ghi ctx.ghosts, ctx.moved lúc chuyển xong.
 * Tách từ so-khach-v7-edit-ui.js (26/12/2026), dùng chung phạm vi của initLive qua ctx (hợp đồng: so-khach-v7-ctx.js). */
(window.SoKhachV7LiveParts ??= {}).undo = ctx => {
  'use strict';
  const { root, api, monthKey, moved, ghosts, showNotice, redraw, submit } = ctx;
  const showRow = rowKey => {
    // SO-GON-04: dòng nằm trong tháng đang thu gọn thì hiện chi tiết tháng đó trước.
    const split = rowKey.indexOf('-');
    ctx.showMonth(monthKey(ctx.findRow(rowKey.slice(0, split), rowKey.slice(split + 1))?.month));
    const row = root.querySelector(`tr[data-row="${rowKey}"]`);
    row?.scrollIntoView({ block: 'center' });
    return row;
  };
  root.addEventListener('click', async event => {
    const go = event.target.closest('.ghost-go');
    if (go) { showRow(go.dataset.goRow); return; }
    const undo = event.target.closest('.ghost-undo');
    if (!undo) return;
    const ghost = ghosts.find(item => `${item.kind}-${item.id}-${item.month}` === undo.dataset.ghost);
    if (!ghost) { showNotice('Chưa hoàn tác gì: ngày của dòng này vừa đổi thêm lần nữa.'); return; }
    undo.disabled = true;
    const result = ghost.kind === 'trip'
      ? await submit('tripInfo', { trip_id: Number(ghost.id), field: 'event_date', value: ghost.oldIso })
      : await submit('legacyEdit', { legacy_row_id: Number(ghost.id), field: 'event_date', value: ghost.oldIso });
    if (api.lastOutcome()?.status !== 'saved') { if (result?.message) showNotice(result.message); undo.disabled = false; return; }
    const at = ghosts.indexOf(ghost);
    if (at >= 0) ghosts.splice(at, 1);
    moved.delete(`${ghost.kind}-${ghost.id}`);
    showNotice('');
    if (redraw()) showRow(`${ghost.kind}-${ghost.id}`);
  });
  Object.assign(ctx, { showRow });
};
