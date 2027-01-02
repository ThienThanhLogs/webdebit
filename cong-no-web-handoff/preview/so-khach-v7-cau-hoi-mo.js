/* Sổ khách V7 bản live — câu hỏi "Chuyển sang tháng…" và ô còn mở trong bảng đi qua một lần vẽ lại sổ (HANG-DOI-GIU-SO-01). Giá lạ đang chờ do lõi nhập
 * giữ (so-khach-v7-loi-nhap.js), không đi qua đây.
 * Câu hỏi có thể mở rất lâu. Hoãn vẽ tới lúc trả lời thì người dùng đọc số nợ cũ mà không biết, nên vẫn vẽ: gỡ ô đang hỏi (còn chữ đã gõ) cùng
 * câu hỏi ra, vẽ xong đặt lại đúng chỗ. Ô mang theo số cũ, nên hỏi xong lõi vẽ thêm lần nữa.
 * Trả lời "Chuyển" rồi thì câu hỏi đóng nhưng ô còn đó, khóa lại, tới khi máy chủ trả lời: cũng đi qua lượt vẽ y như vậy. Mất ô thì màn hiện
 * ngày cũ như chưa bấm gì, và Esc không còn ô nào để thôi. */
globalThis.SoKhachV7OpenAsks = options => {
  'use strict';
  const { root, api, markOf, findMark, say, paintLater } = options;
  let drawn = null;         // bản sổ đang hiện
  let drawnAsking = null;   // bản đã vẽ trong lúc còn câu hỏi mở hay ô đang chờ
  // Câu hỏi của phiếu nhớ sẵn ô của mình (askedCell); câu hỏi của chuyến là hàng ngay dưới dòng, khung khác có thể mở chen vào giữa.
  const list = () => [...root.querySelectorAll?.('.move-ask') ?? []].map(ask => {
    const node = ask.closest('.pay-asking') ?? ask;
    let row = node.askedCell ? null : node.previousElementSibling;
    while (row && !row.dataset.row) row = row.previousElementSibling;
    return { node, cell: node.askedCell ?? row?.querySelector('.info-edit[data-field="event_date"]') };
  }).filter(({ cell }) => cell?.querySelector('input'));
  // Ô ngày còn mở mà không kèm câu hỏi: đang chờ máy chủ (phiếu thu, cấn trừ, chuyến, dòng sổ gốc), hay bị từ chối, gõ sai mà người dùng đã sang ô
  // khác (chuyến, dòng sổ gốc). Chờ đóng ô mới vẽ thì cả sổ đứng số cũ. Ô loại khác gõ sai thì đóng, ghi "Chưa lưu …" tại ô như ô giá (focusMark).
  const openCells = (asks = list()) => [...root.querySelectorAll?.('.saved-receipt-input[readonly],[data-field="event_date"]>.info-input') ?? []]
    .filter(input => !asks.some(({ cell }) => cell.contains(input))).map(input => ({ cell: input.closest('.info-edit,.receipt[data-pid]'), locked: input.readOnly }));
  const opened = new WeakMap();   // ô còn sửa được → số của sổ lúc ô mở
  const rowKey = ({ cell: { dataset } }) => (dataset.kind ? `${dataset.kind}:${dataset.id}` : dataset.trip ? `trip:${dataset.trip}` : null);
  const rowOf = (data, { cell: { dataset } }) => {
    const row = (dataset.kind === 'legacy' ? data?.legacy_rows : data?.trips)?.find(item => String(item.id) === (dataset.id ?? dataset.trip));
    return dataset.kind === 'legacy' ? row?.current : row;
  };
  // Số của ô đang hỏi đã khác số lúc hỏi: đồng ý lúc này là ghi đè số chưa thấy, nên api từ chối lệnh của dòng đó. Ô của phiếu tự so lấy.
  function note(data, asks = list()) {
    for (const ask of asks) {
      const field = ask.cell.dataset.field;
      if (rowKey(ask) && rowOf(drawn, ask)?.[field] !== rowOf(data, ask)?.[field]) api.noteChanged(rowKey(ask));
    }
  }
  // Dòng không còn trong bảng (người khác vừa xóa hay chuyển tháng, người dùng xem tháng khác): câu hỏi mất theo, chữ đã gõ nêu ở "Chưa lưu …".
  // Không bảo "nhập lại ô đó": ô có thể đã mất hẳn. Chỉ ô ngày đi tới đây.
  function lose(ask, before) {
    const { pid, kind, id } = ask.cell.dataset, text = ask.cell.querySelector('input').value.trim(), container = rowOf(before, ask)?.container;
    const label = `ngày "${text}" của ${pid ? `phiếu ${pid}` : container ? `chuyến ${container}` : 'dòng phí lẻ'}`, why = 'dòng này không còn trong bảng đang hiện.';
    // Ô của phiếu giữ mục theo lệnh sửa phiếu; ô của chuyến, dòng sổ gốc nêu qua cửa ngày của lõi.
    if (pid) api.lostCell('receiptMeta', { pid, date: text }, label, why);
    else api.nhapLoi.khongGhiNgay(`${kind === 'legacy' ? 'legacy' : 'trip'}:${id}`, null, { vi: why, label });
    say('');
  }
  function putBack({ node, cell }, place) {
    place.replaceWith(cell);
    if (!node) return;
    const row = cell.closest('tr'), wide = node.querySelector('td');
    if (wide) wide.colSpan = [...row.cells].reduce((sum, item) => sum + item.colSpan, 0);
    if (node.matches('tr')) row.after(node); else row.closest('tbody').after(node);
  }
  function draw(data, drawBook) {
    const asks = list(), boxes = openCells(asks), kept = [...asks, ...boxes], standing = document.activeElement, before = drawn;
    if (asks.length) note(data, asks);
    api.shown?.(asks.map(rowKey));
    // Gửi lại từ một ô còn sửa được mà số của đúng ô đó đã khác lúc mở là ghi đè người khác. Chỉ chặn khi khác: giá của dòng đó thì vừa vẽ, đã thấy.
    for (const box of boxes) if (!box.locked) {
      const now = data => rowOf(data, box)?.[box.cell.dataset.field];
      if (!opened.has(box.cell)) opened.set(box.cell, now(before));
      if (opened.get(box.cell) !== now(data)) api.noteChanged(rowKey(box));
    }
    const marks = kept.map(({ cell }) => markOf(cell));   // trước khi gỡ
    // Bảng xem lại giá dán (so-khach-v7-edit-ui.js): stays(data) còn đúng thì đặt lại dưới đúng dòng.
    const panels = [...root.querySelectorAll?.('.paste-review') ?? []].map(node => ({ node, row: node.previousElementSibling?.dataset.row, held: node.contains(standing) }))
      .filter(({ node }) => node.stays?.(data));
    for (const { node } of panels) node.remove();
    for (const { node, cell } of kept) { node?.remove(); cell.replaceWith(cell.cloneNode(false)); }   // ô rỗng giữ chỗ: các ô khác của dòng không lệch cột
    drawBook(data);
    let again = null;   // chỗ đang giữ tiêu điểm trong thứ vừa gỡ ra
    for (const { node, row, held } of panels) {
      root.querySelector(`.trip-list tr[data-row="${row}"]`)?.after(node);
      if (held) again = node.contains(standing) ? standing : node.querySelector('.paste-cancel');
    }
    drawn = data;
    drawnAsking = kept.length ? data : null;
    kept.forEach((ask, index) => {
      const place = findMark(marks[index]);
      // Ô đang chờ mà dòng không còn (thường vì chính lệnh đó đã chuyển nó đi): nơi gửi lệnh tự báo kết quả.
      if (!place) { if (!ask.locked) lose(ask, before); return; }
      putBack(ask, place);
      if ((ask.node ?? ask.cell).contains(standing)) again = standing;
    });
    again?.focus({ preventScroll: true });
    if (kept.length) paintLater();
  }
  // wait: đã vẽ bản này rồi, chỉ còn chờ trả lời.
  return { draw, note, wait: data => drawnAsking === data && list().length + openCells().length > 0 };
};
// Khung phụ phí đóng bằng × còn số tiền chưa gửi (HANG-DOI-GIU-SO-01 (1)): số vào "Chưa lưu …" theo dòng và loại phí như ô cột phí, còn tới khi
// bấm × ở câu đó hay ô được gõ lại và lưu. o: [ô nhập, loại phí], ô khoản mới đứng trước; dong: các dòng khung đang nhắm. Trùng loại thì số ở ô
// của khoản giữ theo khoản đó. Ô đã vào danh sách thì xóa chữ; còn lại (không đọc ra số, chưa có loại) theo câu ngắn lúc đóng.
globalThis.SoKhachV7OpenAsks.boSoKhung = ({ api, model, tenLoai }, o, dong) => {
  const daCo = new Set();
  for (const [nhap, loai] of o) {
    if (!loai || !dong.length) continue;
    let so; try { so = String(model.parseFeeInput(nhap.value, model.feeSign(loai))); } catch { continue; }
    const trung = daCo.has(loai.id) && Number(nhap.dataset.line), typeId = Number(loai.id);
    daCo.add(loai.id);
    for (const { payload, what } of dong) {
      api.loi.lost({ path: `/api/v7/trips/fees/${trung ? 'replace' : 'set'}`, label: `${tenLoai(typeId)} của ${what}`,
        intent: { ...(trung ? { fee_line_id: trung } : { target: payload }), fee_type_id: typeId, amount_vnd: so } }, [], null);
    }
    nhap.value = nhap.defaultValue;
  }
};
// Bảng xem lại giá dán (so-khach-v7-edit-ui.js) giữ qua lượt vẽ khi các ô sắp dán còn đúng số bảng đang nêu; người khác vừa đổi thì bảng đóng như
// trước, dán lại để xem số mới. Đang ghi thì giữ nguyên. plan(data): kế hoạch dán tính theo bản sổ đó; html(kế hoạch): ruột bảng.
globalThis.SoKhachV7OpenAsks.keepPaste = (box, shown, plan, writing, html) => {
  const seen = next => JSON.stringify(next?.items, (_, value) => (typeof value === 'bigint' ? String(value) : value));
  box.stays = data => {
    if (writing()) return true;
    let next; try { next = plan(data); } catch { return false; }
    if (seen(next) !== seen(shown)) return false;
    if (next.beforeVnd !== shown.beforeVnd) box.firstElementChild.innerHTML = html(next);   // tổng nợ vừa đổi
    return true;
  };
};
