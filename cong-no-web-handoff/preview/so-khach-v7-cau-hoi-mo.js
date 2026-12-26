/* Sổ khách V7 bản live — câu hỏi và ô còn mở trong bảng ("Chuyển sang tháng…", "Giá chỉ 5 đ?") đi qua một lần vẽ lại sổ (HANG-DOI-GIU-SO-01).
 * Câu hỏi có thể mở rất lâu. Hoãn vẽ tới lúc trả lời thì người dùng đọc số nợ cũ mà không biết, nên vẫn vẽ: gỡ ô đang hỏi (còn chữ đã gõ) cùng
 * câu hỏi ra, vẽ xong đặt lại đúng chỗ. Ô mang theo số cũ, nên hỏi xong lõi vẽ thêm lần nữa.
 * Trả lời "Chuyển" rồi thì câu hỏi đóng nhưng ô còn đó, khóa lại, tới khi máy chủ trả lời: cũng đi qua lượt vẽ y như vậy. Mất ô thì màn hiện
 * ngày cũ như chưa bấm gì, và Esc không còn ô nào để thôi. */
globalThis.SoKhachV7OpenAsks = options => {
  'use strict';
  const { root, api, markOf, findMark, placeAtCell, say, paintLater } = options;
  let drawn = null;         // bản sổ đang hiện
  let drawnAsking = null;   // bản đã vẽ trong lúc còn câu hỏi mở hay ô đang chờ
  // Câu hỏi giá và câu hỏi của phiếu nhớ sẵn ô của mình (askedCell); câu hỏi của chuyến là hàng ngay dưới dòng, khung khác có thể mở chen vào giữa.
  const list = () => [...root.querySelectorAll?.('.price-ask,.move-ask') ?? []].map(ask => {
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
  // Không bảo "nhập lại ô đó": ô có thể đã mất hẳn. Chỉ ô ngày và ô đơn giá đi tới đây.
  function lose(ask, before) {
    const { pid, kind, id, trip, field } = ask.cell.dataset, text = ask.cell.querySelector('input').value.trim(), container = rowOf(before, ask)?.container;
    const [action, fields] = pid ? ['receiptMeta', { pid, date: text }] : kind === 'legacy' ? ['legacyEdit', { legacy_row_id: Number(id), field }]
      : kind ? ['tripInfo', { trip_id: Number(id), field }] : ['price', { trip_id: Number(trip) }];
    api.lostCell(action, fields, `${field === 'unit_price_vnd' ? 'đơn giá' : 'ngày'} "${text}" của ${pid ? `phiếu ${pid}` : container ? `chuyến ${container}` : 'dòng phí lẻ'}`,
      'dòng này không còn trong bảng đang hiện.');
    say('');
  }
  function putBack({ node, cell }, place) {
    place.replaceWith(cell);
    if (!node) return;
    const row = cell.closest('tr'), wide = node.querySelector('td');
    if (wide) wide.colSpan = [...row.cells].reduce((sum, item) => sum + item.colSpan, 0);
    if (node.matches('tr')) row.after(node);
    else if (node.matches('tbody')) row.closest('tbody').after(node);
    else { root.append(node); placeAtCell(node, cell); }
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
    for (const { node, cell } of kept) { node?.remove(); cell.replaceWith(cell.cloneNode(false)); }   // ô rỗng giữ chỗ: các ô khác của dòng không lệch cột
    drawBook(data);
    drawn = data;
    drawnAsking = kept.length ? data : null;
    kept.forEach((ask, index) => {
      const place = findMark(marks[index]);
      // Ô đang chờ mà dòng không còn (thường vì chính lệnh đó đã chuyển nó đi): nơi gửi lệnh tự báo kết quả.
      if (!place) { if (!ask.locked) lose(ask, before); return; }
      putBack(ask, place);
      if ((ask.node ?? ask.cell).contains(standing)) standing.focus({ preventScroll: true });
    });
    if (kept.length) paintLater();
  }
  // wait: đã vẽ bản này rồi, chỉ còn chờ trả lời.
  return { draw, note, wait: data => drawnAsking === data && list().length + openCells().length > 0 };
};
