/* Chép câu trả lời và tải bảng của màn thành CSV trên trang Hỏi đáp (6/12/2026, mục tiêu bot hỏi đáp toàn diện).
 *
 * - `copyText(item)`: chữ trả lời cộng các dòng nguồn, để dán vào Zalo hay ghi chú. Chép bằng navigator.clipboard.
 * - `csv(man)`: mọi bảng của màn (màn bảng, hay các khối bảng của màn tổng hợp, so sánh) thành CSV UTF-8 có BOM, phân cách dấu phẩy:
 *   Google Sheet và Excel mở được, chữ Việt không vỡ. Tiền và số đếm ghi số nguyên không chấm nhóm để cộng được; ô trống để trống
 *   (không ghi 0); màn chỉ giữ 50 dòng thì dòng cuối ghi còn bao nhiêu dòng chưa có. Không có bảng: null.
 * Dữ liệu là màn API đã kiểm (v7_hoi_man.clean_man); không gửi gì lên máy chủ. */
globalThis.HoiDapXuat = (() => {
  'use strict';

  function copyText(item) {
    const notes = Array.isArray(item?.notes) ? item.notes.filter(note => typeof note === 'string') : [];
    return [String(item?.text ?? '').trim(), notes.join('\n')].filter(Boolean).join('\n\n');
  }

  // Một ô CSV: số giữ nguyên; chữ có dấu phẩy, ngoặc kép hay xuống dòng thì bọc ngoặc kép; chữ bắt đầu bằng = + - @ thêm ' để
  // bảng tính không hiểu là công thức.
  function cell(value) {
    if (value === null || value === undefined) return '';
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    let text = String(value);
    if (/^[=+\-@]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  // Các bảng của màn, mỗi bảng { tieu_de, cot, dong, con }.
  function tables(man) {
    if (!man || typeof man !== 'object') return [];
    if (man.loai === 'bang' && Array.isArray(man.cot) && Array.isArray(man.dong)) return [man];
    if (man.loai === 'nhieu' && Array.isArray(man.khoi)) return man.khoi.flatMap(tables);
    return [];
  }

  function csv(man) {
    const found = tables(man);
    if (!found.length) return null;
    const lines = [];
    found.forEach((table, index) => {
      if (found.length > 1) {
        if (index) lines.push('');
        lines.push(cell(table.tieu_de ?? `Bảng ${index + 1}`));
      }
      lines.push(table.cot.map(head => cell(head?.nhan)).join(','));
      for (const row of table.dong) lines.push((Array.isArray(row) ? row : []).map(cell).join(','));
      if (Number.isSafeInteger(table.con) && table.con > 0) lines.push(cell(`Còn ${table.con} dòng không có trong màn`));
    });
    return `\uFEFF${lines.join('\r\n')}\r\n`;
  }

  // Giờ tải theo giờ Việt Nam (không theo múi giờ máy), dạng 2026-12-06-1430, cho tên tệp.
  function stamp(now = new Date(), timeZone = 'Asia/Ho_Chi_Minh') {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(part => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}-${parts.hour}${parts.minute}`;
  }

  // Tải CSV về máy: tên tệp theo giờ tải, không chứa tên khách.
  function download(man, now) {
    const text = csv(man);
    if (text === null) return false;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `hoi-dap-${stamp(now)}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }

  return { copyText, csv, download, stamp, tables };
})();
if (typeof module !== 'undefined') module.exports = globalThis.HoiDapXuat;
