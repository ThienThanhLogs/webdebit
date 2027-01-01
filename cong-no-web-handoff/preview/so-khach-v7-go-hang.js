/* Sổ chỉ có cột Khác: gõ theo hàng (NHAP-LIEU-01 mục 8). Chữ số đầu ở ô Khác mở khung chi tiết với chữ số đó; khoản được nhận thì khung đóng, con
 * trỏ sang ô giá chuyến kế. Phím gõ trong lúc chờ không vào khung: giữ lại, tới nơi thì gõ vào đó như vừa gõ. Không tới được (bị từ chối, chưa rõ,
 * người dùng đã làm việc khác) thì số nêu ở dòng tổng. Không tự kéo con trỏ: đi bằng luật xuống hàng của sổ và việc mở, đóng khung.
 * so-khach-v7-fee-ui.js dựng, nạp trước file đó. `frame`: { drawer(), open(next), close(back) }. */
window.SoKhachV7GoHang = (ctx, drawerEl, frame) => {
  'use strict';
  const { root } = ctx;
  const CHO_SO = 3000;   // đợi sổ đọc lại tối đa từng này
  let held = null;   // khoản vừa Enter đang chờ máy chủ
  const keys = [];   // phím gõ trong lúc chờ, còn chưa vào đâu
  const put = (box, value) => { box.value = value; box.dispatchEvent(new Event('input', { bubbles: true })); };
  const send = (el, key) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

  // Số đã gõ mà không còn ô chắc chắn: nêu ở dòng tổng, không dời con trỏ.
  function tray(list) {
    const text = list.reduce((all, key) => (key === 'Backspace' ? all.slice(0, -1) : all + (key.length === 1 ? key : '\n')), '');
    const numbers = text.split(/[\t\r\n]+/).map(word => word.replace(/\D/g, '').replace(/^0+(?=\d)/, '')).filter(Boolean);
    // Vào khay mà không theo cú bấm kế tiếp vào ô.
    if (numbers.length) ctx.loiViec(viec => viec.pasteAt([], { du: numbers }));
  }
  function stop() { held = null; tray(keys.splice(0)); }
  // Dòng ngay dưới dòng đang gõ, như màn đang hiện: đó là chuyến người gõ đang gõ tiếp cho.
  function hangDuoi(target) {
    const rows = [...root.querySelectorAll('table.trip-list tr[data-row]')], at = rows.findIndex(row => row.dataset.row === target.replace(':', '-'));
    return rows[at + 1]?.dataset.row ?? '';
  }
  let duoi = '';

  // Mở khung ở ô Khác của `target`, ô Số tiền mang chữ số đầu. false: khung không nhận (đang giữ số khác chưa lưu).
  function type(target, key) {
    frame.open({ target, hang: true });
    const box = drawerEl.querySelector('.fee-add-amount');
    if (frame.drawer()?.target !== target || !box || box.value) return false;
    put(box, key);
    return true;
  }
  root.addEventListener('keydown', event => {
    const cell = event.target;
    if (event.ctrlKey || event.metaKey || event.altKey || !/^[0-9-]$/.test(event.key) || !cell.matches?.('td.fee-other')) return;
    // Tháng có cột phí riêng thì giữ như cũ (còn chờ chủ quyết).
    if (cell.closest('tr').querySelector('td.fee.own') || ctx.feeTarget(cell.dataset.feeTarget)?.blocked !== '') return;
    event.preventDefault();
    type(cell.dataset.feeTarget, event.key);
  });

  // Tab từ ô giá là sang ô Khác cùng dòng. Mở rồi đóng khung đưa con trỏ về đúng ô đó; giá đang gõ dở được lưu vì con trỏ đã rời ô.
  function tabToOther(el) {
    const row = el.closest('tr[data-row]')?.dataset.row;
    if (!row || el.closest('td')?.dataset.field !== 'unit_price_vnd') return false;
    if (el.matches('input')) send(el, 'Tab');
    frame.open({ target: row.replace('-', ':') });
    frame.close(true);
    return true;
  }
  // Gõ một phím đã giữ vào nơi con trỏ đang đứng. false: nơi đó không nhận.
  function press(key) {
    const el = document.activeElement;
    if (el.matches('.fee-add-amount') && frame.drawer()?.hang) {
      if (key === 'Tab') return false;
      if (key !== 'Enter') put(el, key === 'Backspace' ? el.value.slice(0, -1) : el.value + key);
      else { el.form.requestSubmit(); if (!held) tray(keys.splice(0)); }   // không gửi được (số sai, còn câu hỏi): phần gõ sau không nối vào khung
      return true;
    }
    if (!root.contains(el) || !el.matches('td,input')) return false;
    if (key === 'Tab') return tabToOther(el);
    if (el.matches('td') || key === 'Enter') send(el, key);
    else put(el, key === 'Backspace' ? el.value.slice(0, -1) : el.value + key);
    return true;
  }
  function replay() {
    while (keys.length && !held) {
      const key = keys.shift();
      if (!press(key)) { keys.unshift(key); tray(keys.splice(0)); }
    }
  }

  // Đang chờ: phím là của ô kế, không của khung. Esc, mũi tên, ⇧Tab hay bấm chuột là người dùng làm việc khác.
  document.addEventListener('keydown', event => {
    // Khoản đứng sau một lệnh chưa rõ thì chưa biết tới bao giờ: thôi giữ phím, không thì bàn phím như chết.
    if (held?.id !== undefined && ctx.api.nhapLoi.ketQua(held.id).sau) stop();
    if (!held || event.ctrlKey || event.metaKey || event.altKey || ['Shift', 'CapsLock', 'NumLock'].includes(event.key)) return;
    if (!/^(.|Backspace|Enter|Tab)$/.test(event.key) || event.key === 'Tab' && event.shiftKey) { stop(); return; }
    event.preventDefault();
    event.stopImmediatePropagation();
    keys.push(event.key);
  }, true);
  document.addEventListener('pointerdown', () => { if (held) stop(); }, true);
  document.addEventListener('paste', event => {
    if (!held) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    tray([...keys.splice(0), ...(event.clipboardData?.getData('text/plain') ?? '')]);
  }, true);
  ctx.leaveChecks?.push(() => keys.some(key => /\d/.test(key)));

  return {
    wait(job) { if (frame.drawer()?.hang) { held = job; duoi = hangDuoi(job.where); } },
    // Khoản đã có kết quả (hay chưa rõ). Được nhận thì đợi sổ đọc lại rồi mới đi tiếp: người khác vừa xóa hay chen chuyến trong lúc chờ thì dòng dưới
    // không còn là chuyến người gõ đang gõ cho, số đã giữ vào khay thay vì rơi sang chuyến khác. Lượt đọc không trả lời thì sau CHO_SO đi tiếp theo
    // màn đang thấy, như khi lượt đọc báo lỗi: giữ phím mãi là số đã gõ không hiện ở đâu.
    done(job, { error, clash } = {}) {
      if (job !== held) return;
      if (error || clash) { stop(); return; }
      const doc = job.id ? Promise.race([ctx.api.nhapLoi.cho(job.id), new Promise(het => setTimeout(het, CHO_SO))]) : Promise.resolve();
      doc.then(() => setTimeout(() => {
        if (held !== job) return;   // vừa bấm chuột hay Esc
        held = null;
        const at = document.activeElement;
        // Con trỏ đã ở chỗ khác thì không kéo về (NHAP-LIEU-01 mục 9).
        if (frame.drawer()?.target !== job.where || at !== document.body && !drawerEl.contains(at)) { tray(keys.splice(0)); return; }
        frame.close(false);
        ctx.redraw();   // sổ vừa đọc lại có thể chưa vẽ vì khung còn mở
        if (hangDuoi(job.where) !== duoi) { tray(keys.splice(0)); return; }
        ctx.enterFrom(root.querySelector(`tr[data-row="${job.where.replace(':', '-')}"] > td[data-field="unit_price_vnd"]`));
        replay();
      }));
    },
  };
};
