/* Sổ khách V7 bản live — mảnh HTML của khung xem ảnh chứng từ (CHUNG-TU-01, specs/v7-dan-chung-tu.md; bản C chốt 4/12/2026).
 * Nút bằng hình (biểu tượng nét, chú thích hiện khi rê chuột), ảnh nhỏ, thanh phóng, cột "số đã ghi trên phiếu" và ô phiếu chưa
 * có ảnh. Hàm thuần: không đụng ctx hay DOM, so-khach-v7-images-ui.js ghép lại. Tiền, ngày, tháng định dạng bằng CongNoFormat
 * (ARCH-03: trang không tự cộng trừ tiền; độ rộng thanh trừ nợ dùng barWidth tính bằng số nguyên). */
const SoKhachV7ImageViewerHtml = (() => {
  'use strict';
  const { esc, full, barWidth, dateText, monthLabel, receiptNote } = typeof CongNoFormat !== 'undefined' ? CongNoFormat : require('./cong-no-format.js');

  // Biểu tượng 24×24 nét 2px, vẽ theo bộ Lucide (giấy phép ISC); chỉ giữ các hình khung xem ảnh dùng.
  const PATHS = {
    close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>',
    maximize: '<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/>',
    minimize: '<path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="m14 10 7-7"/><path d="m3 21 7-7"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    minus: '<path d="M5 12h14"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    imagePlus: '<path d="M16 5h6"/><path d="M19 2v6"/><path d="M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/><circle cx="9" cy="9" r="2"/>',
    clip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
    cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
    hash: '<path d="M4 9h16"/><path d="M4 15h16"/><path d="M10 3 8 21"/><path d="m16 3-2 18"/>',
  };
  const icon = (name, size = 20) => `<svg class="icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor"`
    + ` stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${PATHS[name]}</svg>`;
  // Nút chỉ có hình: chú thích là title (rê chuột) và aria-label (máy đọc màn hình) cùng một câu.
  const iconButton = (cls, name, label, size = 20) =>
    `<button type="button" class="icon-btn ${cls}" title="${esc(label)}" aria-label="${esc(label)}">${icon(name, size)}</button>`;

  // Thanh phóng kiểu Word: − nấc + và số %. Nấc do so-khach-v7-image-zoom.js vẽ khi biết ảnh có mức "thấy cả ảnh" hay không.
  const zoomControl = () => '<div class="image-zoom" role="group" aria-label="Phóng to, thu nhỏ ảnh">'
    + `<button type="button" class="icon-btn image-zoom-out" title="Thu nhỏ (Ctrl + lăn chuột)" aria-label="Thu nhỏ ảnh" disabled>${icon('minus')}</button>`
    + '<span class="image-zoom-ticks"></span>'
    + `<button type="button" class="icon-btn image-zoom-in" title="Phóng to (Ctrl + lăn chuột)" aria-label="Phóng to ảnh">${icon('plus')}</button>`
    + '<button type="button" class="image-zoom-level" title="Về vừa khung">100%</button></div>';

  // Ảnh nhỏ ở đáy khung (ảnh thật do khung xem nạp sau, trước đó hiện số thứ tự) và ô nét đứt đính thêm ảnh.
  function thumbs(count, index, canAdd) {
    const tiles = Array.from({ length: count }, (_, i) => `<button type="button" class="image-thumb-pick${i === index ? ' on' : ''}" data-index="${i}"`
      + ` title="Ảnh ${i + 1}/${count}" aria-label="Xem ảnh ${i + 1}/${count}"${i === index ? ' aria-current="true"' : ''}><span>${i + 1}</span></button>`).join('');
    return tiles + (canAdd ? iconButton('image-add', 'imagePlus', 'Đính thêm ảnh: chọn ảnh, Ctrl+V hoặc kéo thả', 22) : '');
  }

  // Phiếu chưa có ảnh: chỗ dán vẽ thành phím Ctrl + V, nút chọn ảnh trong máy. Phiếu đã hủy chỉ báo không đính được.
  const emptyBox = voided => voided
    ? `<div class="image-empty"><span class="image-empty-icon">${icon('imagePlus', 28)}</span><span>Phiếu đã hủy, không đính thêm ảnh.</span></div>`
    : `<div class="image-empty"><span class="image-empty-icon">${icon('imagePlus', 28)}</span>`
      + '<span class="image-empty-keys"><kbd>Ctrl</kbd>+<kbd>V</kbd> hoặc kéo thả ảnh vào đây</span>'
      + `<button type="button" class="image-add-file">${icon('folder', 18)}Chọn ảnh</button></div>`;

  const sentence = text => { const low = String(text ?? '').toLocaleLowerCase('vi'); return low.charAt(0).toLocaleUpperCase('vi') + low.slice(1); };
  const chip = (name, title, text, extra = '') => `<span class="image-fact-chip${extra}" title="${title}">${icon(name, 16)}${text}</span>`;
  // Phần trừ nợ của phiếu: còn hiệu lực; phiếu đã hủy thì phần bị hủy cùng lệnh hủy (như danh sách phiếu ở thẻ Sổ, DA-THU-01).
  function liveLines(receipt) {
    const voided = receipt.voided_by_event != null;
    return (receipt.allocations ?? []).filter(line => (voided ? line.superseded_by_event === receipt.voided_by_event : line.superseded_by_event == null));
  }

  // Cột phải khi xem lớn: số đã ghi trên phiếu để so với ảnh — số tiền to, chip hình thức / ngày / tham chiếu, thanh màu trừ nợ.
  function facts(receipt) {
    if (!receipt) return '';
    const voided = receipt.voided_by_event != null;
    const sum = full(receipt.amount_vnd).replace(/ đ$/, '');
    const note = receiptNote(receipt.reference, receipt.date).label;
    const lines = liveLines(receipt);
    const tone = (line, i) => (line.kind === 'advance' ? 'advance' : `tone-${i % 3}`);
    const name = line => (line.kind === 'advance' ? 'Ứng trước' : `Nợ tháng ${monthLabel(String(line.month ?? ''))}`);
    const split = lines.length ? '<div class="image-facts-split"><span class="image-facts-label">Trừ vào nợ</span>'
      + `<span class="image-facts-bar" aria-hidden="true">${lines.map((line, i) => `<span class="${tone(line, i)}" style="width:${barWidth(line.amount_vnd, receipt.amount_vnd)}%"></span>`).join('')}</span>`
      + lines.map((line, i) => `<span class="image-facts-line"><i class="${tone(line, i)}"></i><span>${esc(name(line))}</span><b>${esc(full(line.amount_vnd))}</b></span>`).join('')
      + '</div>' : '';
    return '<aside class="image-facts" aria-label="Số đã ghi trên phiếu">'
      + `<div class="image-facts-sum"><span class="image-facts-label">Số tiền trên phiếu</span><strong>${voided ? `<s>${esc(sum)}</s>` : esc(sum)}<small> đ</small></strong></div>`
      + '<div class="image-facts-chips">'
      + chip('cash', 'Hình thức', esc(sentence(receipt.method)))
      + chip('calendar', 'Ngày trả', esc(dateText(receipt.date)))
      + chip('hash', 'Tham chiếu', note ? esc(note) : '—', note ? '' : ' none')
      + `</div>${split}</aside>`;
  }

  return { icon, iconButton, zoomControl, thumbs, emptyBox, facts };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7ImageViewerHtml;
