/* Gọi lại câu đã hỏi bằng ↑ ↓ ở ô gõ trang Hỏi đáp, như dòng lệnh của Claude Code (6/12/2026, specs/hoi-web.md).
 *
 * - Ô trống mà bấm ↑: điền câu vừa hỏi. Bấm tiếp ↑ lùi về câu cũ hơn, ↓ tới câu mới hơn; quá câu mới nhất thì ô trống lại.
 * - Sửa chữ của câu vừa gọi lại thì thôi gọi lại: từ đó ↑ ↓ là phím di chuyển con trỏ như thường.
 * - Ô đang có chữ tự gõ thì ↑ ↓ giữ việc thường (ô nhiều dòng vẫn lên xuống dòng). Bảng lệnh "/" hay chọn khách "@" đang mở thì
 *   phím thuộc bảng đó (hoi-dap-lenh.js bắt ở pha capture và đánh dấu đã dùng).
 * - Câu đã hỏi giữ trong sessionStorage của tab, như cuộc hỏi (hoi-dap-chung.js): tối đa 50 câu, câu trùng câu liền trước không ghi
 *   thêm. "Cuộc mới" không xóa, như lịch sử lệnh của Claude Code; đóng tab thì mất.
 * Hàm thuần `them`, `buoc` để test Node gọi thẳng. */
globalThis.HoiDapGoiLai = (() => {
  'use strict';
  const KEY = 'congno.hoi-dap.cau-da-hoi';
  const MAX = 50;

  // Danh sách sau khi ghi một câu: bỏ khoảng trắng hai đầu, bỏ câu trống và câu trùng câu liền trước, giữ 50 câu mới nhất.
  function them(list, text) {
    const clean = String(text ?? '').trim();
    const kept = list.filter(item => typeof item === 'string' && item);
    return (clean && kept.at(-1) !== clean ? [...kept, clean] : kept).slice(-MAX);
  }

  // Chỗ đang xem sau một lần bấm. `at`: chỗ trong danh sách dài `length` (null là chưa gọi lại, ô trống);
  // `dir`: -1 là ↑ (cũ hơn), +1 là ↓ (mới hơn). Trả null là về ô trống.
  function buoc(length, at, dir) {
    if (!length) return null;
    if (at === null) return dir < 0 ? length - 1 : null;
    const next = at + dir;
    if (next < 0) return 0;
    return next >= length ? null : next;
  }

  function doc() {
    try {
      const list = JSON.parse(sessionStorage.getItem(KEY));
      return Array.isArray(list) ? them(list, '') : [];
    } catch { return []; }   // sessionStorage tắt hoặc dữ liệu hỏng: coi như chưa hỏi câu nào
  }

  function ghi(text) {
    try { sessionStorage.setItem(KEY, JSON.stringify(them(doc(), text))); } catch { /* đầy hoặc bị tắt: chỉ mất phần gọi lại */ }
  }

  // Gắn vào ô gõ. `onChange`: gọi sau khi đổi chữ trong ô (trang tính lại chiều cao ô và nút Gửi).
  function gan(input, onChange) {
    let at = null;
    input.addEventListener('keydown', event => {
      if ((event.key !== 'ArrowUp' && event.key !== 'ArrowDown') || event.defaultPrevented || event.isComposing
        || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
      const list = doc();
      if (at === null || input.value !== list[at]) {
        at = null;
        if (input.value !== '' || event.key === 'ArrowDown') return;
      }
      event.preventDefault();
      at = buoc(list.length, at, event.key === 'ArrowUp' ? -1 : 1);
      input.value = at === null ? '' : list[at];
      input.setSelectionRange(input.value.length, input.value.length);
      onChange?.();
    });
  }

  return { buoc, gan, ghi, them, KEY };
})();
if (typeof module !== 'undefined') module.exports = globalThis.HoiDapGoiLai;
