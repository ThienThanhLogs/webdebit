/* Sổ khách V7 bản live — phần vẽ và lời của màn nhập liệu (NHAP-LIEU-01; specs/so-khach-loi-nhap.md mục 9, 10). Không nghe phím, chuột, không dời tiêu
 * điểm (so-khach-v7-loi-dom.js), không gửi lệnh (so-khach-v7-loi-gui.js). Hai phần:
 * - SoKhachV7LoiVe.tao(...): vẽ ô số theo trạng thái của lõi. so-khach-v7-loi-dom.js dựng và gọi.
 * - phần 've' của trang: các hàng chuyến đang vẽ, lời hỏi cạnh ô (đơn giá lạ: GIA-DON-VI-01 sửa đổi 26/12/2026; phụ phí chờ xóa, chưa ghi: PHI-ROI-O-01
 *   sửa đổi 30/12 và 31/12/2026), câu ở dòng tổng và câu "Chưa lưu …". Số chờ nằm ở lõi, ở đây chỉ đọc. Trường ctx: so-khach-v7-ctx.js. */
const SoKhachV7LoiVe = (() => {
  'use strict';

  function tao({ s, loi, khoa, dung, cellAt, addrOf, typeName, model, fmt, escape, fieldNames }) {
    const format = (col, value) => (value === null ? '' : col === 'price' ? fmt(value) : model.formatVnd(BigInt(value)));
    let drawn = new Map();       // số các ô theo bản vừa vẽ
    let sauVe = new Set();       // các lệnh đã có từ lần vẽ cả sổ đó
    const touched = new Map();   // ô đã vẽ khác bản sổ từ lần vẽ cả sổ gần nhất
    const original = new Map();  // ô → { html, label, value } trước khi vẽ đè
    function keep(el, o) {
      if (!original.has(el)) original.set(el, { html: el.innerHTML, label: el.getAttribute('aria-label'), value: drawn.get(khoa(o)) ?? null });
      return original.get(el);
    }
    const typingIn = el => el.contains(document.activeElement) && document.activeElement.matches('input[data-loi]');
    function inputHtml(o, value) {
      const legacy = o.row.startsWith('legacy:');
      const cls = o.col !== 'price' ? 'fee-own-input' : legacy ? 'info-input money-input' : 'money-input';
      const name = o.col !== 'price' ? typeName(o.col) : legacy ? `${fieldNames.unit_price_vnd[0].toUpperCase()}${fieldNames.unit_price_vnd.slice(1)}` : 'Đơn giá';
      return `<input class="${cls}" data-loi inputmode="numeric" aria-label="${escape(name)} mới" value="${escape(value)}">`;
    }
    const noteHtml = text => `<span class="cell-error" role="status">${escape(text)}</span>`;
    const button = (kind, id, text, extra = '') => `<button type="button" class="loi-${kind}" data-loi-nut="${kind}" data-id="${escape(id)}"${extra}>${text}</button>`;
    // Chữ sai bỏ lại ở một ô: ô còn mở tới lần vẽ cả sổ; vẽ rồi thì ô về số của sổ, câu "Chưa lưu" đứng cạnh tới khi ô mở lại hay nhận số khác.
    const boDo = new Map();   // ô → { addr, text, was: số của ô lúc bỏ lại }
    const chuBoDo = key => (boDo.has(key) ? `<span class="cell-error unsaved" role="status">Chưa lưu "${escape(boDo.get(key).text)}"</span>` : '');
    // Ruột ô không đổi thì không ghi lại: ghi lại lúc đang nhấn chuột là chữ vừa nhấn biến mất và trình duyệt bỏ cú bấm.
    const viet = (el, html) => {
      const mau = document.createElement('template');
      mau.innerHTML = html;
      if (mau.innerHTML !== el.innerHTML) el.innerHTML = html;
    };
    // Chữ "xóa?" ở ô phí chờ xóa do CSS vẽ, chữ trong ô vẫn đúng là số của sổ; ô có số chưa ghi thì chữ trong ô là số vừa gõ (chép thì hỏi ctx.heldText).
    function paintCell(o) {
      const el = cellAt(o);
      if (!el || o.row === dung || typingIn(el)) return;
      const was = keep(el, o), key = khoa(o);
      const command = s.outbox.findLast(c => c.op !== 'add' && khoa(c.addr) === key), said = s.notices.findLast(x => x.kind === 'xung-dot' && khoa(x.addr) === key), open = s.mo.get(key);
      el.classList.remove('price-held', 'fee-held', 'fee-void', 'is-saving', 'loi-chua-luu');
      if (was.label === null) el.removeAttribute('aria-label'); else el.setAttribute('aria-label', was.label);
      const now = loi.shown(o);
      const plain = () => (now === was.value ? was.html : escape(format(o.col, now)));
      if (open) { el.innerHTML = inputHtml(o, open.text) + noteHtml(open.loi ?? ''); return; }
      if (command?.state === 'ask') {
        const value = command.value;
        if (o.col === 'price') {
          el.classList.add('price-held');
          el.innerHTML = `${fmt(value)}<i class="odd-q" aria-hidden="true">?</i>`;
          el.setAttribute('aria-label', `Đơn giá ${fmt(value)}, chưa ghi`);
        } else if (value === null) {
          el.classList.add('fee-void');
          el.innerHTML = was.html;
          el.setAttribute('aria-label', `${was.label}, chờ xóa`);
        } else {
          el.classList.add('fee-held');
          el.innerHTML = `${format(o.col, value)}<i class="odd-q" aria-hidden="true">?</i>`;
          el.setAttribute('aria-label', `${was.label}, đã gõ ${format(o.col, value)}, chưa ghi`);
        }
        el.insertAdjacentHTML('beforeend', chuBoDo(key));
        return;
      }
      if (command) {
        const why = s.chan.get('tat') ?? s.chan.get(command.saw.month);
        viet(el, plain() + (why ? `<small class="loi-chu">chưa lưu${why === 'MONTH_LOCKED' ? ', tháng đang khóa' : ''}</small>` : ''));
        // Dấu "đang lưu" đứng tại chỗ tới lần vẽ cả sổ kế tiếp, sau đó chỉ Thành tiền của dòng còn chờ.
        if (!why && sauVe.has(command.id)) return;
        el.classList.add(why ? 'loi-chua-luu' : 'is-saving');
        const total = el.closest('tr').lastElementChild;
        if (!why && o.col !== 'fee:domestic' && total !== el) { total.textContent = '…'; total.classList.add('is-saving'); }
        return;
      }
      if (said) {
        el.classList.add('loi-chua-luu');
        const mine = said.value === null ? 'xóa' : format(o.col, said.value);
        // Số chưa lưu luôn đứng cạnh số của sổ, dù bị từ chối vì lý do gì: người đọc không được tưởng số của mình đã vào sổ. Riêng đụng số người khác mà màn
        // chưa vẽ số của họ (moi false) thì chỉ nói "chưa lưu": chưa có gì đúng để nêu hay để chọn.
        const cho = said.moi === false;
        el.innerHTML = `<span class="loi-cua-toi">${escape(mine)}</span><small class="loi-chu">chưa lưu${!cho && (said.moi || said.value !== now) ? ` · sổ đang có ${escape(format(o.col, now) || 'trống')}` : ''}</small>`
          + (cho ? '' : said.moi ? button('ghi', said.id, 'Ghi số của tôi') + button('giu', said.id, 'Giữ số đang có') : button('giu', said.id, '×', ' aria-label="Bỏ số này"'));
        return;
      }
      viet(el, plain() + chuBoDo(key));
    }
    // Vẽ một ô theo trạng thái lõi và nhớ là đã đụng tới nó.
    const veO = o => { touched.set(khoa(o), o); paintCell(o); };
    function paint() {
      for (const item of boDo.values()) touched.set(khoa(item.addr), item.addr);
      for (const c of s.outbox) if (c.op !== 'add') touched.set(khoa(c.addr), c.addr);
      for (const x of s.notices) if (x.kind === 'xung-dot') touched.set(khoa(x.addr), x.addr);
      for (const d of s.mo.values()) touched.set(khoa(d.addr), d.addr);
      for (const o of touched.values()) paintCell(o);
      // Ô nhập đang mở đi theo chữ của lõi (số vừa lấy từ khay) và nêu lý do chữ sai.
      const box = document.activeElement?.matches?.('input[data-loi]') ? document.activeElement : null, o = box && addrOf(box);
      if (!o || !s.draft || khoa(s.draft.addr) !== khoa(o)) return;
      if (box.value !== s.draft.text) box.value = s.draft.text;
      let note = box.parentElement.querySelector('.cell-error');
      if (!note) { box.insertAdjacentHTML('afterend', noteHtml('')); note = box.nextElementSibling; }
      note.textContent = s.draft.loi ?? '';
    }
    return {
      format, inputHtml, noteHtml, button, boDo, original, keep, typingIn, veO, paint,
      soVe: cells => { drawn = cells; },                    // sổ vừa vẽ: số các ô theo bản đó
      boVeCu: () => { original.clear(); touched.clear(); },   // bảng vừa vẽ lại: các ô cũ không còn
      daVe: ids => { sauVe = new Set(ids); },               // các lệnh đã có lúc vẽ xong
    };
  }
  return { tao };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7LoiVe;

(window.SoKhachV7LiveParts ??= {}).ve = ctx => {
  'use strict';
  const { root, api, model, escape, fmt, showNotice } = ctx;

  const find = (data, key) => {
    const [kind, id] = String(key).split('-'), row = (kind === 'trip' ? data?.trips : data?.legacy_rows)?.find(item => String(item.id) === id);
    return row ? { kind, id, row, now: kind === 'trip' ? row : row.current ?? {} } : null;
  };
  // Ô giá này gõ được không: cùng điều kiện với webTripRow, legacyTripRow (so-khach-v7-trips-ui.js).
  const takesPrice = item => Boolean(item) && (item.kind === 'trip' ? !item.row.deleted && !['pending_review', 'rejected'].includes(item.row.status)
    : item.row.editable === true && Boolean(item.row.current) && !item.now.deleted);
  const priceOf = item => String(item?.now.unit_price_vnd ?? '');   // '' là sổ chưa có giá
  // Hàng mà tờ giấy có thể không có: chuyến chờ kiểm (nghi trùng), đã loại, hay người khác vừa xóa mà màn chưa kịp vẽ.
  const isDoubt = item => !item || (item.kind === 'trip' ? !takesPrice(item) : item.now.deleted === true);
  // Dòng phí lẻ: không container, không đơn giá, mà cũng không phải chuyến thiếu giá.
  const isLoose = item => Boolean(item) && !item.now.container && priceOf(item) === '' && (item.kind === 'trip' ? item.row.is_fee_only === true : !model.legacyPriceMissing(item.row));

  const card = () => root.querySelector?.('.trip-card') ?? null;
  const shownMonth = () => card()?.closest('section')?.id.slice(6) ?? null;   // id "thang-2026-09"
  const rowAt = key => root.querySelector(`.trip-list tr[data-row="${CSS.escape(key)}"]`);
  const keyOf = cell => cell?.closest?.('.trip-list tr[data-row]')?.dataset.row ?? null;

  // Các hàng chuyến đang vẽ, theo luật con trỏ (so-khach-v7-con-tro.js).
  const rows = () => {
    const missing = new Set(ctx.missingPrice(ctx.snapshot).map(item => item.key)), all = !card()?.matches('.is-todo');
    return [...root.querySelectorAll('.trip-list tr[data-row]')].map(tr => {
      const { row } = tr.dataset, item = find(ctx.snapshot, row);
      // Vừa được duyệt mà màn chưa vẽ lại: ô giá còn chỉ đọc nên số gõ ở đó chưa vào sổ, vẫn là hàng chưa chắc.
      const doubt = isDoubt(item) || item.kind === 'trip' && !tr.querySelector(':scope>td.unit-price.editable');
      const empty = doubt ? priceOf(item) === '' : missing.has(row) && takesPrice(item);
      return { row, shown: all || tr.matches('.todo-row'), empty, gone: !item || Boolean(item.now.deleted), takes: takesPrice(item), owes: empty && takesPrice(item), work: ctx.rowWork(tr),   // takes: sổ còn nhận đơn giá; owes: còn nợ một đơn giá, kể cả dòng màn chưa kịp vẽ
        doubt, loose: isLoose(item) };
    });
  };

  // Một ô không ghi được nữa vào danh sách "Chưa lưu …". Tên lệnh của ô chỉ tầng gửi viết nên mượn lenh() của nó; số để trống vì nhãn đã nêu số.
  function chuaLuu(kind, id, col, label, why) {
    const { path, body } = SoKhachV7LoiGui.lenh({ cell: { row: { kind, id: Number(id) }, col }, op: 'clear', value: null, saw: { state: 'null' } });
    api.loi.lost({ path, intent: body, label }, [], why);
  }

  // ---- đơn giá ----
  // Dòng không còn nhận đơn giá mà còn số chưa ghi: nêu số đó ở "Chưa lưu".
  function matGia(key, value, name) {
    const [kind, id] = key.split('-');
    chuaLuu(kind, id, 'price', `đơn giá "${fmt(value)}" của ${name ? `chuyến ${name}` : 'dòng phí lẻ'}`, 'dòng này không còn sửa được trong sổ.');
  }
  // Lời hỏi của một giá chờ ở dòng `key`. Thế nào là lạ: so-khach-v7-gia-la.js.
  function priceWords(key, value) {
    const item = find(ctx.snapshot, key), now = priceOf(item);
    if (!item) return null;
    const odd = SoKhachV7GiaLa.oddAt(ctx.snapshot, item.kind, item.id, value), loose = isLoose(item);
    const text = loose && !odd ? `Giá ${fmt(value)} đ?` : SoKhachV7GiaLa.question(value, odd), more = now ? `Sổ đang có ${fmt(now)} đ` : loose ? 'Dòng phí lẻ, không phải chuyến' : '';
    return { text, more, how: 'Enter để sửa, mũi tên phải rồi Enter để vẫn ghi.' };
  }
  const priceMustAsk = (key, value) => { const item = find(ctx.snapshot, key); return Boolean(item) && (isLoose(item) || Boolean(SoKhachV7GiaLa.oddAt(ctx.snapshot, item.kind, item.id, value))); };

  // ---- phụ phí ----
  // Số ở một ô cột riêng đang gộp những khoản nào và câu hỏi trước khi xóa; null khi ô trống hay dòng không nhận phụ phí. type "domestic": Nội địa.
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
        recount ? `Thành tiền ${model.formatVnd(recount.beforeVnd)} → ${model.formatVnd(recount.afterVnd)}` : ''].filter(Boolean).join(' · ') };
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
        gapVnd ? `chênh của sổ cũ ${signed(gapVnd)}` : '', info.row.vat_vnd == null ? '' : 'chưa gồm VAT'].filter(Boolean).join(' · ') };
  }
  // Khoản lõi giữ chờ mà phải bỏ (người khác vừa đổi đúng ô đó, cột vừa bị bỏ) vào danh sách "Chưa lưu …" như số chưa ghi được: ô khác lưu xong thì câu vẫn
  // còn, tới khi chính ô này được ghi hay người dùng bấm ×. Phí còn tính vào nợ mà ô hết dấu chờ.
  let lost = [];   // [ô, lý do] chưa nói
  function tellLostWaits() {
    if (!lost.length) return;
    for (const [{ target, type, what, amount }, why] of lost) chuaLuu(...target.split(':'), `fee:${type}`, amount === null ? `lệnh xóa ${what}` : what, why);
    lost = [];
    showNotice('');
  }
  // Người khác vừa đổi đúng ô đang chờ: nói ô đang có gì (số vừa gõ), hay bảo xem lại rồi xóa lại (lệnh xóa).
  const changedWhy = (seen, typed) => (typed
    ? `ô này vừa đổi thành ${seen.split('|').filter(Boolean).map(value => model.formatVnd(BigInt(value))).join(' và ') || 'trống'}. Xem lại rồi gõ lại.`
    : 'ô này vừa đổi. Xem lại rồi xóa lại.');
  // target: 'trip:11' | 'legacy:2'. amount: số vừa gõ, null là lệnh xóa.
  function feeChanged(target, type, amount) {
    const info = ctx.feeTarget(target);
    if (!info) return;
    const name = type === 'domestic' ? model.PART_NAMES.domestic : ctx.feeTypeName(Number(type));
    const what = amount === null ? `${name} của ${info.what}` : `${name} ${model.formatVnd(amount)} của ${info.what}`;
    lost.push([{ target, type, what, amount }, changedWhy(feeClear(target, type)?.seen ?? '', amount !== null)]);
    tellLostWaits();
  }
  function feeLost(target, type, amount) {
    const what = (amount === null ? feeClear(target, type) : feeAsk(target, type, amount))?.what;
    if (!what) return;
    lost.push([{ target, type, what, amount }, `bảng không còn cột này. ${amount === null ? 'Xóa' : 'Gõ'} ở ô Khác.`]);
    tellLostWaits();
  }

  // ---- dòng tổng: câu "Hết chuyến…" và nút đếm ----
  const LIMIT = 8;   // nêu từng ấy số, còn lại đếm; rê chuột đọc đủ. Chỗ chật thì xuống dòng hai, rồi nêu ít hơn, chật nữa thì chỉ đếm (texts)
  function sentence(list) {
    const told = list.map(({ row, value }) => {
      const first = row && rowAt(row)?.cells[0].textContent, number = first?.match(/\d+/)?.[0];   // dòng phí lẻ không có số thứ tự
      return `${/\d/.test(value) ? fmt(value) : value}${first ? ` (dòng ${number ?? 'phí lẻ'})` : ''}`;
    });
    const why = list.some(item => item.row === null && item.end) ? 'Hết chuyến · ' : '', start = why ? 'chưa ghi' : 'Chưa ghi';
    const naming = some => `${start} ${told.slice(0, some).join(', ')}${told.length > some ? ` và ${told.length - some} số khác` : ''}`;
    const texts = Array.from({ length: LIMIT }, (_, at) => LIMIT - at).filter(some => some === LIMIT || some < told.length - 1).map(naming);
    return { why, texts: [...texts, told.length > 1 ? `${start} ${told.length} số` : texts[0].replace(/ \(.*/, '')], full: `${why}${start} ${told.join(', ')}` };
  }
  // Ô chữ chật thì bỏ "Hết chuyến ·" trước, rồi nút đếm, rồi nêu bớt số, sau cùng chỉ đếm (có một số thì giữ số đó, bỏ số dòng). Đo chữ thật: phông của máy, cỡ chữ và số dài ngắn mỗi lúc mỗi khác.
  const fit = typeof ResizeObserver === 'function' ? new ResizeObserver(([{ target }]) => {
    const said = target.querySelector('.odd-extra'), words = document.createRange();
    const cut = () => { const size = words.getBoundingClientRect(); return size.width > said.getBoundingClientRect().width + 0.1 || size.height > 40; };   // quá 40px là sang dòng ba
    target.classList.remove('no-why', 'no-count', 'two');
    if (!said) return;
    [said.lastChild.data] = target.texts;
    words.selectNodeContents(said);
    for (const name of ['no-why', 'no-count']) if (cut()) target.classList.add(name);
    // Bỏ chữ quanh rồi mà riêng các số vẫn không vừa: hai số trở lên thì xuống dòng hai trước khi bớt số, người chép giấy phải đọc được từng số.
    if (target.many && cut()) target.classList.add('two');
    for (const text of target.texts.slice(1)) if (cut()) said.lastChild.data = text;
  }) : null;
  // Câu và nút đếm ở dòng tổng (so-khach-v7-loi-dong-tong.js gọi). true khi có chuyện để nói.
  function drawFoot(note, list, count) {
    const said = list.length ? sentence(list) : null;
    const words = said ? `<span class="odd-extra" role="status" title="${escape(said.full)}">${said.why && `<span class="odd-why">${said.why}</span>`}${escape(said.texts[0])}</span>` : '';
    const now = words + count;
    let end = note.querySelector('.odd-end:not(.loi-cuoi)');
    if ((end?.source ?? '') !== now) {
      fit?.disconnect();
      if (!end) { note.insertAdjacentHTML('beforeend', '<span class="odd-end"></span>'); end = note.lastElementChild; }
      // Nút đếm giữ nguyên, chỉ đổi chữ ngay trong nút chữ của nó: bấm nút lúc còn số gõ dở thì số đếm đổi giữa lúc nhấn và nhả chuột, thay nút (hay
      // nút chữ) lúc đó là trình duyệt bỏ cú bấm.
      const button = end.querySelector('.odd-count');
      end.querySelector('.odd-extra')?.remove(); end.insertAdjacentHTML('afterbegin', words);
      if (button && count) button.firstChild.data = count; else button?.remove();
      if (!button && count) end.insertAdjacentHTML('beforeend', `<button type="button" class="odd-count">${count}</button>`);
      end.source = now; end.texts = said?.texts; end.many = list.length > 1;
      if (now) fit?.observe(end); else end.remove();
    }
    return now !== '';
  }

  // ---- số chờ của lõi, cho phần khác ----
  const heldPrices = () => ctx.loiCho?.() ?? [];
  const feeWaits = () => ctx.loiPhiCho?.() ?? [];
  // Chép: số của sổ ở một ô giá hay ô phí có số chưa ghi, liền không dấu chấm.
  const heldText = cell => { const item = find(ctx.snapshot, keyOf(cell)); return cell.matches('.fee-held') ? String(model.feeOf(item.row, Number(cell.dataset.feeType)) ?? '') : priceOf(item); };
  // Cú bấm chuột (không phải Enter trên nút) vào ô đang chờ: khung phụ phí không mở theo cú đó.
  const heldClick = (event, cell) => event.detail !== 0 && cell.matches('.price-held,.fee-void,.fee-held');
  // Đang lọc thì chưa được ẩn hàng này (so-khach-v7-kieu-bang-ui.js).
  const cursorHolds = row => Boolean(ctx.loiGiu?.(shownMonth(), row));

  // so-khach-v7-edit-ui.js còn một dòng void đọc năm tên đầu và còn đăng ký writePrice; so-khach-v7-fee-ui.js còn đọc feeHold và còn đăng ký feeSend.
  // Hợp đồng ctx đòi mỗi tên có nơi ghi và có người đọc: bỏ hai dòng này cùng các dòng bên đó.
  void [ctx.writePrice, ctx.feeSend];
  Object.assign(ctx, { keepPrice: null, priceSaved: null, typedIn: null, heldPaste: null, heldValue: null, feeHold: null });

  Object.assign(ctx, { matGia, veChan: drawFoot, loiHang: rows, hoiGia: priceWords, giaPhaiHoi: priceMustAsk, heldPrices, heldText, heldClick, cursorHolds,
    feeClear, feeAsk, feeWaits, tellLostWaits, feeLost, feeChanged });
};
