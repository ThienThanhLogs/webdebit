/* Thẻ phiếu thu nháp dưới câu trả lời trên trang Hỏi đáp (HOI-LAM-01 mục 1, specs/hoi-web.md): bot soạn phiếu, không ghi gì.
 * Thẻ cho thấy khách, số tiền, ngày, tham chiếu sẽ điền và nút "Mở sổ để ghi": nút để phiếu ở sessionStorage rồi mở Sổ khách với
 * khung Ghi phiếu thu điền sẵn (HoiDapChung.moPhieu, đường điền sẵn của PHIEU-WEB-01 mục 4). Người hỏi kiểm lại rồi tự bấm Ghi.
 * Ngày trống thì ô ngày trong khung để trống, người gõ ngày hay bấm Hôm nay. Mọi chữ gán bằng textContent. Khung nổi chỉ có nút, không vẽ thẻ. */
globalThis.HoiDapPhieu = (() => {
  'use strict';
  const phien = globalThis.HoiDapChung;
  const format = typeof CongNoFormat !== 'undefined' ? CongNoFormat : null;
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const dayText = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

  function row(list, label, value, className = '') {
    list.append(el('dt', '', label), el('dd', className, value));
  }

  // Một thẻ cho một phiếu nháp đã qua HoiDapChung.cleanDrafts.
  function the(draft) {
    const card = el('section', 'hdp');
    card.setAttribute('aria-label', `Phiếu thu nháp cho ${draft.ten}`);
    const head = el('div', 'hdp-dau');
    head.append(el('strong', '', 'Phiếu thu nháp'), el('span', 'hdp-chua', 'Chưa ghi'));
    const list = el('dl', 'hdp-ds');
    row(list, 'Khách', draft.ten);
    row(list, 'Số tiền', format ? format.full(draft.so_tien_vnd) : draft.so_tien_vnd, 'hdp-tien');
    row(list, 'Ngày', draft.ngay ? dayText(draft.ngay) : 'Chưa có, gõ ở Sổ khách');
    if (draft.tham_chieu) row(list, 'Tham chiếu', draft.tham_chieu);
    const foot = el('div', 'hdp-chan');
    const open = el('button', 'hdp-mo', 'Mở sổ để ghi');
    open.type = 'button';
    open.title = `Mở sổ ${draft.ten} với khung Ghi phiếu thu điền sẵn`;
    open.addEventListener('click', () => phien.moPhieu(draft));
    foot.append(open, el('span', 'hdp-luu-y', 'Bot chưa ghi gì. Kiểm lại trong khung rồi bấm Xem lại, Ghi.'));
    card.append(head, list, foot);
    return card;
  }

  return { the };
})();
