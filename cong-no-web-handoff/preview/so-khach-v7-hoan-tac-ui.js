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
    // ?nhap-loi=1: lần đổi ngày đã đi qua lõi thì Hoàn tác là ý định của lõi, số đã thấy là ngày và tháng lần đó để lại (NHAP-LIEU-01 chặng 4).
    const id = api.nhapLoi?.hoanTac(`${ghost.kind}:${ghost.id}`) ?? null;
    if (id === 'cho') { showNotice('Đang lưu ngày của dòng này. Đợi xong rồi bấm lại.'); return; }
    undo.disabled = true;
    if (id !== null) {
      const result = await coreResult(id);
      if (result.ket !== 'saved' && result.ket !== 'same') {
        api.nhapLoi.bo(id);
        // Nêu dòng và ngày không được đưa về, cùng dạng với các câu "Chưa lưu ô ngày của chuyến …" (kiểm nhập liệu v384).
        const cell = `ô ngày của ${ghost.kind === 'trip' ? 'chuyến' : 'dòng'} ${ghost.container || 'phí lẻ'} (${ghost.oldIso.split('-').reverse().join('/')})`;
        const why = result.code === 'CELL_CHANGED' ? 'ngày của dòng này vừa đổi thêm lần nữa.' : result.cau || 'xem lại dòng này rồi thử lại.';
        showNotice(`Chưa lưu ${cell}: chưa hoàn tác được, ${why}`);
        undo.disabled = false;
        return;
      }
    } else {
      const result = ghost.kind === 'trip'
        ? await submit('tripInfo', { trip_id: Number(ghost.id), field: 'event_date', value: ghost.oldIso })
        : await submit('legacyEdit', { legacy_row_id: Number(ghost.id), field: 'event_date', value: ghost.oldIso });
      if (api.lastOutcome()?.status !== 'saved') { if (result?.message) showNotice(result.message); undo.disabled = false; return; }
      showNotice('');
    }
    const at = ghosts.indexOf(ghost);
    if (at >= 0) ghosts.splice(at, 1);
    moved.delete(`${ghost.kind}-${ghost.id}`);
    if (redraw()) showRow(`${ghost.kind}-${ghost.id}`);
  });
  // Đợi lõi biết kết quả: mất trả lời thì đợi tới khi người dùng bấm Thử lại ở đầu sổ.
  const coreResult = id => new Promise(done => {
    let stop = null;
    const look = () => { const result = api.nhapLoi.ketQua(id); if (result.ket) { stop?.(); done(result); } };
    stop = api.nhapLoi.nghe(look);
    look();
  });
  Object.assign(ctx, { showRow });
};
