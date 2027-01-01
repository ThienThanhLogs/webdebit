/* Sổ khách V7 bản live — ngày gõ thêm lúc lệnh chuyển trước còn đang đi (NHAP-LIEU-01, secondMove 'hold'). Lệnh trước được nhận thì ngày này mới
 * đi, số đã thấy là ngày lệnh trước để lại. Không gửi được thì nêu dòng, chữ đã gõ và vì sao, không bỏ im. Ô nhập mở và đóng ở so-khach-v7-edit-ui.js. */
window.SoKhachV7NgayCho = (ctx, cell) => {
  'use strict';
  const { model, api, todayIso, monthKey, dateText } = ctx, { findRow, rowValues, findMark, openInfoEdit, savedInPlace } = cell;
  let cho = 0;   // số ngày đang hẹn gửi: rời trang lúc này thì hỏi trước
  // them: { text, chot: đã Enter hay rời ô, here: con trỏ còn ở ô }. left: ngày lệnh trước để lại, null khi lệnh trước không đi được.
  // ten: số container lúc gửi lệnh trước, vì dòng có thể đã mất khỏi sổ.
  function goTiep(spot, { kind, id }, them, left, ten) {
    const row = `${kind}:${id}`, chu = them.text.trim();
    if (!chu) return;   // ô bị xóa trắng: không có ngày nào để mất
    let value = null, sai = null;
    try { value = model.parseCellEdit('event_date', chu, todayIso()); } catch (error) { sai = error.message; }
    // vi: lý do trong câu "Chưa lưu …"; null là "nhập lại ô đó".
    const drop = (vi = sai) => api.nhapLoi.khongGhiNgay(row, value, { vi, ten, chu: value ? null : chu });
    const send = ve => {   // ve: nội dung sổ lúc bắt đầu đợi lõi
      const now = findRow(kind, id);
      if (!now || rowValues(kind, now).deleted) return drop('dòng này không còn trong sổ.');
      const date = rowValues(kind, now).event_date, cell = findMark(spot);
      if (value && date === value) return;
      if (!left || date !== left) return drop();   // lệnh trước không đi được, hay đã có người đổi tiếp ngày này
      if (them.here && cell) return openInfoEdit(cell, them);
      // Con trỏ đã sang ô khác: không mở lại ô. Đã chốt và cùng tháng thì gửi luôn; phải hỏi chuyển tháng thì chỉ nêu.
      if (!value || !them.chot || monthKey(value) !== monthKey(now.month)) return drop();
      // Đang gõ ô khác thì sổ chưa vẽ lại, lõi còn nhớ tháng cũ của dòng: gửi lúc này là bị từ chối. Đợi lõi thấy dòng ở tháng mới;
      // sổ đã vẽ lại (thay cả nội dung) mà vẫn chưa thấy thì thôi đợi.
      if (api.nhapLoi.thang(row) !== String(now.month).slice(0, 7)) {
        const nay = ctx.root.firstElementChild;
        if (ve && ve !== nay) return drop();
        cho += 1;
        return setTimeout(() => { cho -= 1; send(ve ?? nay); }, 300);
      }
      if (api.nhapLoi.doiNgay(row, value) === null) return drop();
      if (cell) savedInPlace(cell, dateText(value));
    };
    send();
  }
  return { goTiep, dangDoi: () => cho > 0 };
};
