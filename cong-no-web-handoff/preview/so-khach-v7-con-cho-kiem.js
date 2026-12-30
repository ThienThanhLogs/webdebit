/* Sổ khách V7 bản live — chuyến vừa sửa số container hay ngày mà máy chủ còn giữ CHỜ KIỂM (NEWTRIP-01, thẻ v404).
 * Máy chủ giữ chuyến khi số mới trông như trùng, và không tự tính lại khi số đã đúng: chỉ người bấm "Tính vào sổ" mới đưa tiền về nợ. Nên câu báo phải đứng
 * tới lúc đó, hoặc tới khi người dùng bấm ×. Phần này nhớ chuyến nào, viết câu, ghép câu với tin khác (cùng chỗ với câu "Chưa lưu …", notSaved, cũng ở lại
 * tới khi hết đúng), và tắt câu khi nó hết đúng; lõi (showNotice trong so-khach-v7-ui.js) đưa cả câu lên màn.
 * edited() được gọi ở chỗ mọi lệnh sửa chuyến đi qua khi đã lưu (onTripEdited của so-khach-v7-api.js): gõ ở ô, chuyển tháng, Hoàn tác, Thử lại.
 * Chuyến còn chờ kiểm hay không thì đọc từ bản sổ, nên người khác kết luận hay xóa chuyến là câu tự hết. */
globalThis.SoKhachV7StillHeld = options => {
  'use strict';
  const { model, dateText, reasonText, notSaved, unclear, notice } = options;
  const NAMED = 3;   // nêu tên từng ấy chuyến, còn lại đếm
  const held = new Map();   // mã chuyến → vì sao lần sửa vừa rồi làm nó bị giữ; '' khi nó đã bị giữ từ trước
  function edited({ trip_id: id, field }, result) {
    if (!['container', 'event_date'].includes(field) || !result) return;
    if (!result.pending_review) held.delete(String(id));
    else held.set(String(id), result.reason ? reasonText(result.reason) ?? 'Nghi trùng' : '');
  }
  const lower = text => text.charAt(0).toLowerCase() + text.slice(1);
  function text(data) {
    const trips = (data?.trips ?? []).filter(trip => trip.status === 'pending_review' && !trip.deleted && held.has(String(trip.id)));
    if (!trips.length) return '';
    const sums = trips.map(trip => model.heldAmount(trip, data.vat)).filter(sum => sum.amountVnd !== null);
    const money = sums.length ? `: ${model.formatVnd(sums.reduce((all, sum) => all + sum.amountVnd, 0n))} đ${sums.some(sum => sum.vat) ? ' (chưa gồm VAT)' : ''} chưa tính vào nợ.`
      : ', chưa tính vào nợ.';
    if (trips.length > 1) {
      const names = trips.slice(0, NAMED).map(trip => trip.container).join(', ') + (trips.length > NAMED ? ` và ${trips.length - NAMED} chuyến khác` : '');
      return `${trips.length} chuyến CHỜ KIỂM (${names})${money} Bấm "chờ kiểm" ở từng dòng để tính lại.`;
    }
    const [trip] = trips, why = held.get(String(trip.id)), who = `Chuyến ${trip.container} (${dateText(trip.event_date).slice(0, 5)})`;
    return why ? `${who} thành CHỜ KIỂM, ${lower(why)}${money}` : `${who} vẫn CHỜ KIỂM${money} Bấm "chờ kiểm" ở dòng đó để tính lại.`;
  }
  let said = '', message = '', own = '';   // câu chờ kiểm lõi vừa ghép; cả câu lõi vừa đưa lên màn, và phần tin riêng trong đó
  const stay = data => [notSaved(), said = text(data)].filter(Boolean);
  // lost: các câu phải ở lại; own: tin vừa tới ("Đã lưu." trơn đứng cạnh chúng thì bỏ); message: cả câu sẽ lên màn.
  function compose(data, value, named) {
    const parts = stay(data), lost = parts.join(' ');
    own = lost && value === 'Đã lưu.' ? '' : String(value ?? '');
    message = named([own, ...parts.filter(part => !own.includes(part))].join(' ').trim());
    return { lost, own, message };
  }
  // Sau mỗi lần vẽ sổ: có người vừa kết luận hay xóa chuyến thì chỉ câu chờ kiểm đổi. Tin đứng cạnh nó còn nguyên, tin khác đang hiện (có nút Hoàn tác) cũng vậy.
  // Còn lệnh chưa rõ kết quả (unclear) thì để yên: câu nhắc Thử lại đang ở băng đầu sổ.
  function drawn(data) {
    if (unclear() || text(data) === said) return;
    const toast = window.CongNoThongBao, now = toast?.shown?.() ?? '';
    if (now === '' || now === message) notice(now && own);
    else if (stay(data).length) notice('');
    else toast.keep('');
  }
  return { edited, compose, drawn, forget: () => held.clear() };
};
if (typeof module !== 'undefined') module.exports = globalThis.SoKhachV7StillHeld;
