/* Sổ chỉ có cột Khác: gõ theo hàng (NHAP-LIEU-01 mục 8). Chữ số đầu ở ô Khác mở khung chi tiết với chữ số đó; khoản được nhận thì khung đóng, con
 * trỏ sang ô giá chuyến kế. Phím gõ trong lúc chờ không vào khung: giữ lại, tới nơi thì gõ vào đó như vừa gõ. Không đi tiếp được (bị từ chối, chưa rõ,
 * phải hỏi Thành tiền, người dùng đã làm việc khác) thì số gõ sau Enter là của chuyến sau: nêu ở dòng tổng, không thành khoản thứ hai, tới khi bấm vào
 * khung. Thứ tự chuyến và bước xuống giá hàng kế là của lõi nhập liệu, cùng lượt gõ với cột giá.
 * so-khach-v7-fee-ui.js dựng, nạp trước file đó. `frame`: { drawer(), open(next), close(back) }. */

// Chữ tới một ô từ bàn phím điện thoại hay bộ gõ: beforeinput hay ghép chữ, không có phím đọc được. Dùng chung cho gõ theo hàng (dưới) và trạng thái
// sau cú bấm bị chặn (so-khach-v7-loi-gui.js). su(event, hung): hung là ô này đang bị hứng, chữ không ở lại đó mà tới nhan(cụm chữ) hay xoaLui().
// Trình duyệt không cho chặn phần đang ghép nên nó hiện tạm trong ô: tra() trả ô về chữ cũ và đưa phần đó đi, gọi trước mọi việc có thể đọc ô.
window.SoKhachV7ChuGhep = (nhan, xoaLui) => {
  'use strict';
  let ghep = null;   // lượt ghép đang bị hứng
  const tra = (cum = ghep?.chu) => {
    if (!ghep) return;
    const { o, truoc, da } = ghep;
    ghep.da = true; o.value = truoc;   // đánh dấu trước: đặt lại chữ của ô có thể phát compositionend ngay
    if (!da) nhan(cum);
  };
  return {
    tra,
    dangGhep: () => Boolean(ghep?.o.isConnected),
    su(event, hung) {
      const { type, target } = event;
      // Lượt ghép mới thay ghi nhớ cũ: lượt bị cắt ngang mà không có compositionend thì số cũ không được đè lên chữ gõ sau.
      if (type === 'compositionstart') ghep = hung ? { o: target, truoc: target.value, chu: '', da: false } : null;
      else if (type === 'compositionend') { tra(event.data); ghep = null; }
      else if (!hung) return;
      else if (type === 'compositionupdate') { if (ghep) ghep.chu = event.data; }
      else if (!/^insert(CompositionText|LineBreak)$/.test(event.inputType)) {   // beforeinput; LineBreak là Enter
        event.preventDefault();
        if (event.inputType === 'insertText') nhan(event.data); else if (event.inputType === 'deleteContentBackward' && !ghep) xoaLui();
      }
    },
  };
};

window.SoKhachV7GoHang = (ctx, drawerEl, frame) => {
  'use strict';
  const { root } = ctx;
  const CHO_SO = 3000;   // đợi sổ đọc lại tối đa từng này
  let held = null;   // khoản vừa Enter đang chờ máy chủ
  const keys = [];   // phím gõ trong lúc chờ, còn chưa vào đâu
  let daGui = null;   // khung gõ theo hàng đã Enter một khoản: chữ số gõ tiếp ở ô Số tiền của nó không thành khoản nữa
  let daVaoKhay = false;   // đã có số của chuyến sau vào khay: đi tiếp nữa là số kế lệch một chuyến
  let dangGo = false;   // số đó còn đang gõ dở
  const put = (box, value) => { box.value = value; box.dispatchEvent(new Event('input', { bubbles: true })); };
  const send = (el, key) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const conMo = () => daGui !== null && frame.drawer() === daGui;   // mở lại khung là một khung khác
  const enter = () => { daGui = frame.drawer(); daVaoKhay = false; };
  const vaoKhay = key => { daVaoKhay ||= /^[0-9]$/.test(key); dangGo = ctx.loiViec(viec => viec.phimKhay(key)) !== ''; };

  // Số đã gõ mà không còn ô chắc chắn: nêu ở dòng tổng, không dời con trỏ.
  function tray(list) {
    const text = list.reduce((all, key) => (key === 'Backspace' ? all.slice(0, -1) : all + (key.length === 1 ? key : '\n')), '');
    const numbers = text.split(/[\t\r\n]+/).map(word => word.replace(/\D/g, '').replace(/^0+(?=\d)/, '')).filter(Boolean);
    // Vào khay mà không theo cú bấm kế tiếp vào ô.
    if (numbers.length) ctx.loiViec(viec => viec.pasteAt([], { du: numbers }));
  }
  // Khung còn mở thì từng phím vào khay như gõ ở ô dừng, số đang gõ dở không bị cắt đôi.
  const layHet = () => keys.splice(0).map(phim => phim.key);
  function stop() {
    held = null;
    const list = layHet();
    if (conMo()) list.forEach(vaoKhay); else tray(list);
  }

  // Mở khung ở ô Khác của `target`, ô Số tiền mang chữ số đầu. false: khung không nhận (đang giữ số khác chưa lưu).
  function type(target, key) {
    ctx.loiViec(viec => viec.moLuot(target));
    frame.open({ target, hang: true });
    const box = drawerEl.querySelector('.fee-add-amount');
    if (frame.drawer()?.target !== target || !box || box.value) return false;
    put(box, key);
    return true;
  }
  // Sau cú bấm bị chặn, chỉ trạng thái đó xử lý phím (api.nhapLoi.roi): tới khi nó hết, ở đây không đụng phím hay lượt dán nào.
  const biChan = () => ctx.api.nhapLoi.roi.dang();
  root.addEventListener('keydown', event => {
    const cell = event.target;
    if (biChan() || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || !/^[0-9-]$/.test(event.key) || !cell.matches?.('td.fee-other')) return;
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
      else { enter(); el.form.requestSubmit(); if (!held) stop(); }   // không gửi được (số sai, còn câu hỏi): phần gõ sau là của chuyến sau
      return true;
    }
    if (!root.contains(el) || !el.matches('td,input')) return false;
    if (key === 'Tab' && !el.matches('.unit-total')) return tabToOther(el);
    if (el.matches('td') || key === 'Enter') send(el, key);
    else put(el, key === 'Backspace' ? el.value.slice(0, -1) : el.value + key);
    return true;
  }
  // Mỗi phím giữ lại mang bản nhìn lúc bấm: gõ lại thì lõi lấy số đã thấy từ đó, sổ vừa đọc lại không làm người gõ "đã thấy" số của người khác.
  function replay() {
    while (keys.length && !held) {
      const { key, nhin } = keys.shift();
      ctx.loiViec(viec => viec.theoBanNhin(nhin));
      let nhan;
      try { nhan = press(key); } finally { ctx.loiViec(viec => viec.theoBanNhin(null)); }
      if (!nhan) tray([key, ...layHet()]);
    }
  }

  // Đang chờ: phím là của ô kế, không của khung. Esc, mũi tên, ⇧Tab hay bấm chuột là người dùng làm việc khác.
  document.addEventListener('keydown', event => {
    if (biChan()) return;
    // Phím đang ghép chữ không bao giờ là chữ số hay Enter.
    const key = event.isComposing && event.key !== 'Tab' ? 'Process' : event.key, { target } = event, giu = () => { event.preventDefault(); event.stopImmediatePropagation(); };
    if (key === 'Enter' || key === 'Tab') boGo.tra();   // phần đang ghép đi trước phím này
    // Khoản đứng sau một lệnh chưa rõ thì chưa biết tới bao giờ: thôi giữ phím, không thì bàn phím như chết.
    if (held?.id !== undefined && ctx.api.nhapLoi.ketQua(held.id).sau) stop();
    if (event.ctrlKey || event.metaKey || event.altKey || ['Shift', 'CapsLock', 'NumLock'].includes(event.key)) return;
    if (held) {
      // Phím của bộ gõ hay bàn phím điện thoại: chữ của nó tới sau, bằng ghép chữ hay beforeinput. Enter của bộ gõ không được gửi khung.
      if (key === 'Process' || key === 'Unidentified') { if (event.key === 'Enter') event.preventDefault(); return; }
      if (!/^(.|Backspace|Enter|Tab)$/.test(key) || key === 'Tab' && event.shiftKey) { stop(); return; }
      giu();
      keys.push({ key, nhin: ctx.loiViec(viec => viec.banNhin()) });
      return;
    }
    // Enter vừa gửi khoản: từ đây chữ số là của chuyến sau.
    if (!conMo()) { if (key === 'Enter' && frame.drawer()?.hang && target.matches?.('.fee-add-amount,.fee-add-note')) enter(); return; }
    const oSo = target.matches?.('.fee-add-amount'), hoi = target.closest?.('.fee-confirm');
    if (!oSo && !hoi) return;
    // Tab, ⇧Tab khi chưa gõ mù gì là người dùng đi trong khung hay hộp: chữ gõ từ đó là của họ.
    if (key === 'Tab' && (event.shiftKey || !daVaoKhay)) { daGui = null; return; }
    // Ở hộp hỏi Thành tiền: Enter, dấu cách của người đã gõ mù không được bấm Ghi; chưa gõ gì thì hai phím đó vẫn trả lời hộp.
    const cua = /^[0-9]$/.test(key) || (oSo || daVaoKhay) && (/^([.,\s]|Backspace|Enter)$/.test(key)) || key === 'Tab' && dangGo;
    if (cua) { giu(); vaoKhay(key); }
  }, true);
  // Bấm vào khung hay vào ô Khác là người dùng muốn gõ thêm khoản ở đó.
  document.addEventListener('pointerdown', event => {
    boGo.tra();   // trước khi nút Thêm đọc ô
    if (held) stop();
    if (drawerEl.contains(event.target) || event.target.closest?.('td.fee-other')) daGui = null;
    dangGo = false;
  }, true);
  document.addEventListener('paste', event => {
    if (biChan() || !held && !(conMo() && event.target.matches?.('.fee-add-amount'))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    tray([...layHet(), ...(event.clipboardData?.getData('text/plain') ?? '')]);
  }, true);
  ctx.leaveChecks?.push(() => keys.some(phim => /\d/.test(phim.key)));

  // Chữ từ bàn phím điện thoại và bộ gõ đi cùng đường với phím: đang chờ thì giữ lại cho ô kế, đã dừng thì vào khay, không ở lại khung vừa gửi phí.
  const nhanPhim = key => { if (held) keys.push({ key, nhin: ctx.loiViec(viec => viec.banNhin()) }); else vaoKhay(key); };
  const boGo = window.SoKhachV7ChuGhep(cum => { for (const chu of cum ?? '') if (/[0-9]/.test(chu)) nhanPhim(chu); }, () => nhanPhim('Backspace'));
  const hung = target => !biChan() && (held ? drawerEl.contains(target) : conMo() && target.matches?.('.fee-add-amount'));
  let choGhep = null;   // khoản đã được nhận mà lượt ghép chưa xong: xong mới sang ô kế, không thì khung đóng giữa chừng và chữ mất
  for (const type of ['beforeinput', 'compositionstart', 'compositionupdate', 'compositionend']) {
    document.addEventListener(type, event => {
      boGo.su(event, hung(event.target));
      if (type === 'compositionend' && choGhep) setTimeout(di, 0, choGhep);
    }, true);
  }
  function di(job) {
    if (held !== job) return;   // vừa bấm chuột hay Esc
    if (boGo.dangGhep()) { choGhep = job; return; }
    choGhep = held = null;
    const at = document.activeElement;
    // Con trỏ đã ở chỗ khác thì không kéo về (NHAP-LIEU-01 mục 9).
    if (frame.drawer()?.target !== job.where || at !== document.body && !drawerEl.contains(at)) { tray(layHet()); return; }
    daGui = null;
    frame.close(false);
    ctx.redraw();   // sổ vừa đọc lại có thể chưa vẽ vì khung còn mở
    ctx.loiViec(viec => viec.xongHang(job.where), true);
    replay();
  }

  return {
    // Enter gửi khoản từ trạng thái bị chặn: bộ nghe ở trên không thấy phím đó.
    daEnter() { if (frame.drawer()?.hang && !conMo()) enter(); },
    wait(job) { if (frame.drawer()?.hang) held = job; },
    // Khoản đã có kết quả (hay chưa rõ). Được nhận thì đợi sổ đọc lại rồi mới đi tiếp: bước xuống hàng so thứ tự chuyến của bản sổ mới với bản lúc người
    // dùng chọn ô, nên người khác vừa xóa hay chen chuyến thì lõi dừng. Lượt đọc không trả lời thì sau CHO_SO đi tiếp theo màn đang thấy, như khi lượt đọc
    // báo lỗi: giữ phím mãi là số đã gõ không hiện ở đâu.
    done(job, { error, clash } = {}) {
      if (job !== held) return;
      if (error || clash || daVaoKhay) { stop(); return; }
      const doc = job.id ? Promise.race([ctx.api.nhapLoi.cho(job.id), new Promise(het => setTimeout(het, CHO_SO))]) : Promise.resolve();
      doc.then(() => setTimeout(di, 0, job));
    },
  };
};
