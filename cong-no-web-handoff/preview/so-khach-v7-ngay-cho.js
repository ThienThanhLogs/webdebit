/* Sổ khách V7 bản live — ngày gõ thêm lúc lệnh chuyển trước còn đang đi (NHAP-LIEU-01, secondMove 'hold'). Lệnh trước được nhận thì ngày này mới
 * đi, số đã thấy là ngày lệnh trước để lại. Không gửi được thì nêu dòng, chữ đã gõ và vì sao, không bỏ im. Từ lúc chốt tới lúc vào sổ hay bị từ chối,
 * ô hiện ngày này kèm "chưa lưu" và dòng tổng nêu nó, kể cả khi sổ vẽ lại. Ô nhập mở và đóng ở so-khach-v7-edit-ui.js. */
window.SoKhachV7NgayCho = (ctx, cell) => {
  'use strict';
  const { model, api, todayIso, monthKey, dateText, dayHtml, escape } = ctx, { findRow, rowValues, findMark, openInfoEdit, savedInPlace } = cell;
  let cho = 0;   // số ngày đang hẹn gửi: rời trang lúc này thì hỏi trước
  const neu = new Map();   // "trip:12" → ngày đã chốt chưa vào sổ: { spot, kind, id, chu, ten, di: đã giao cho lõi (ô hiện dấu "đang lưu") }
  const CHUA = 'chưa lưu';
  const doc = chu => { try { return dateText(model.parseCellEdit('event_date', chu, todayIso())); } catch { return chu; } };
  const trongSo = ({ kind, id }) => { const row = findRow(kind, id); return row && rowValues(kind, row).event_date; };
  function ve() {
    ctx.root.querySelector('.ngay-cho')?.remove();
    for (const muc of neu.values()) {
      const td = muc.di ? null : findMark(muc.spot);
      if (!td) continue;
      if (td.querySelector('input')) { td.querySelector('.cell-error').textContent = CHUA; continue; }
      const so = trongSo(muc);
      td.classList.remove('is-saving'); td.classList.add('loi-chua-luu');
      td.innerHTML = `<span class="loi-cua-toi ngay-cho-o">${escape(muc.chu)}</span><small class="loi-chu">${CHUA}${so ? ` · sổ đang có ${escape(dateText(so))}` : ''}</small>`;
    }
    const note = neu.size && ctx.root.querySelector('.trip-card .subtotal-note');
    if (note) note.insertAdjacentHTML('beforeend', `<span class="ngay-cho" role="status">${[...neu.values()]
      .map(muc => `Chưa lưu ngày ${escape(muc.chu)} của ${muc.kind === 'trip' ? 'chuyến' : 'dòng'} ${escape(muc.ten)}`).join(' · ')}</span>`);
  }
  // Gỡ dấu ở ô: chỉ gỡ thứ do file này vẽ, lõi đã vẽ lời của nó vào ô thì để yên.
  function traO(muc) {
    const td = findMark(muc.spot);
    if (!td) return;
    const box = td.querySelector('.cell-error'), so = trongSo(muc);
    if (box?.textContent === CHUA) box.textContent = '';
    if (!td.querySelector('.ngay-cho-o')) return;
    td.classList.remove('loi-chua-luu');
    td.innerHTML = dayHtml(so ? dateText(so) : '');
  }
  function thoi(row) {
    const muc = neu.get(row);
    if (!muc) return;
    neu.delete(row);
    traO(muc);
    ve();
  }
  // Enter hay rời ô lúc lệnh trước còn đi: chữ đã chốt.
  function giu(spot, { kind, id }, chu, ten) {
    const muc = { spot, kind, id, chu: doc(chu.trim()), ten, di: false };
    neu.set(`${kind}:${id}`, muc);
    ve();
    return muc;
  }
  // them: { text, chot: đã Enter hay rời ô, here: con trỏ còn ở ô }. left: ngày lệnh trước để lại, null khi lệnh trước không đi được.
  // ten: số container lúc gửi lệnh trước, vì dòng có thể đã mất khỏi sổ.
  function goTiep(spot, { kind, id }, them, left, ten) {
    const row = `${kind}:${id}`, chu = them.text.trim();
    thoi(row);
    if (!chu) return;   // ô bị xóa trắng: không có ngày nào để mất
    let value = null, sai = null;
    try { value = model.parseCellEdit('event_date', chu, todayIso()); } catch (error) { sai = error.message; }
    let muc = null;   // ngày này đang phải đợi sổ vẽ lại
    // vi: lý do trong câu "Chưa lưu …"; null là "nhập lại ô đó".
    const drop = (vi = sai) => { thoi(row); api.nhapLoi.khongGhiNgay(row, value, { vi, ten, chu: value ? null : chu }); };
    const send = ve => {   // ve: nội dung sổ lúc bắt đầu đợi lõi
      const now = findRow(kind, id);
      if (!now || rowValues(kind, now).deleted) return drop('dòng này không còn trong sổ.');
      const date = rowValues(kind, now).event_date, cell = findMark(spot);
      if (value && date === value) return thoi(row);
      if (!left || date !== left) return drop();   // lệnh trước không đi được, hay đã có người đổi tiếp ngày này
      if (them.here && cell) { thoi(row); return openInfoEdit(cell, them); }
      // Con trỏ đã sang ô khác: không mở lại ô. Đã chốt và cùng tháng thì gửi luôn; phải hỏi chuyển tháng thì chỉ nêu.
      if (!value || !them.chot || monthKey(value) !== monthKey(now.month)) return drop();
      // Đang gõ ô khác thì sổ chưa vẽ lại, lõi còn nhớ tháng cũ của dòng: gửi lúc này là bị từ chối. Đợi lõi thấy dòng ở tháng mới;
      // sổ đã vẽ lại (thay cả nội dung) mà vẫn chưa thấy thì thôi đợi.
      if (api.nhapLoi.thang(row) !== String(now.month).slice(0, 7)) {
        const nay = ctx.root.firstElementChild;
        if (ve && ve !== nay) return drop();
        muc ??= giu(spot, { kind, id }, chu, ten);
        cho += 1;
        // Người gõ đã đổi ngày khác ở ô này trong lúc đợi (thoi, hay một ngày mới được giữ): ngày cũ thôi đi.
        return setTimeout(() => { cho -= 1; if (neu.get(row) === muc) send(ve ?? nay); }, 300);
      }
      const done = api.nhapLoi.doiNgay(row, value);
      if (done === null) return drop();
      if (muc) {   // đã nêu thì dòng tổng giữ câu tới khi máy chủ trả lời
        muc.di = true;
        done.then(() => { if (neu.get(row) === muc) thoi(row); });
      }
      if (cell) { cell.classList.remove('loi-chua-luu'); savedInPlace(cell, dateText(value)); }
    };
    send();
  }
  return { goTiep, dangDoi: () => cho > 0, giu, thoi, veNgayCho: ve };
};
