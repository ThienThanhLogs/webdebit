/* Gõ câu tiếp khi bot đang tra ở trang Hỏi đáp, như Claude Code cho xếp tin nhắn sau (7/12/2026, specs/hoi-web.md).
 *
 * - Đang tra mà bấm Enter (hay chọn lệnh hỏi sẵn): câu không gửi ngay mà nằm ở dòng "Gửi khi tra xong" trên ô gõ; ô gõ trống lại,
 *   gõ tiếp được. Gõ thêm câu nữa thì nối vào câu đang chờ (xuống dòng), như Claude Code gộp các tin đã xếp thành một lượt.
 * - Câu trả lời về bình thường: câu chờ tự gửi, vào cùng cuộc hỏi (bot nhớ ngữ cảnh như hỏi tiếp).
 * - Thôi chờ (nút hay Esc) hoặc câu đang tra bị lỗi: câu chờ không gửi mà về lại ô gõ để người dùng xem rồi gửi lại.
 * - Nút "Sửa" trên dòng chờ: đưa câu về ô gõ để sửa, thôi chờ gửi.
 * Câu chờ chỉ giữ trong trang: chuyển trang hay tải lại thì mất (câu đang tra vẫn tiếp tục như cũ). Gán chữ bằng textContent.
 * Hàm thuần `noi`, `sauKhiTra` để test Node gọi thẳng. */
globalThis.HoiDapChoGui = (() => {
  'use strict';
  const MAX = 1000;   // như MAX_QUESTION của hoi-dap-chung.js và maxlength của ô gõ

  // Câu chờ sau khi xếp thêm `text`: bỏ khoảng trắng hai đầu, nối câu sau xuống dòng dưới câu trước, cắt ở 1000 ký tự.
  function noi(queued, text) {
    const parts = [queued, text].map(part => String(part ?? '').trim()).filter(Boolean);
    return parts.join('\n').slice(0, MAX);
  }

  // Câu đang tra vừa xong (`last` là mục cuối của cuộc hỏi): 'gui' khi đã có câu trả lời thường; 'tra-lai' khi thôi chờ hay lỗi.
  function sauKhiTra(last) {
    return last?.k === 'a' && !last.thoi && !last.error ? 'gui' : 'tra-lai';
  }

  /* Gắn vào trang. `box`: dòng chờ (ẩn khi không có câu chờ), `textEl`: chỗ hiện câu, `editButton`: nút Sửa, `input`: ô gõ.
   * `send(text)`: gửi câu như bấm Gửi (trang ghi câu vào ↑ ↓ rồi gọi phiên). `onChange`: gọi sau khi đổi chữ trong ô gõ.
   * Trả { xep(text) → true khi đã xếp, co() → có câu chờ không }. */
  function gan({ phien, box, textEl, editButton, input, send, onChange }) {
    let queued = '';
    let wasPending = Boolean(phien.state.pending);

    function show() {
      box.hidden = !queued;
      textEl.textContent = queued;
      textEl.title = queued;
    }

    // Câu chờ về lại ô gõ, đứng trước chữ người dùng đang gõ dở (nếu có).
    function backToInput() {
      input.value = noi(queued, input.value);
      queued = '';
      show();
      onChange?.();
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }

    function xep(text) {
      const next = noi(queued, text);
      if (!next || !phien.state.pending) return false;
      queued = next;
      show();
      return true;
    }

    editButton.addEventListener('click', backToInput);
    phien.on(() => {
      const done = wasPending && !phien.state.pending;
      wasPending = Boolean(phien.state.pending);
      if (!done || !queued) return;
      if (sauKhiTra(phien.state.items.at(-1)) === 'tra-lai') { backToInput(); return; }
      const text = queued;
      queued = '';
      show();
      // Gửi sau lượt vẽ này: trang vẽ xong câu trả lời vừa về rồi mới thêm câu chờ vào cuộc hỏi.
      setTimeout(() => { if (!phien.state.pending) send(text); else { queued = noi(text, queued); show(); } }, 0);
    });
    show();
    return { xep, co: () => Boolean(queued) };
  }

  return { gan, noi, sauKhiTra };
})();
if (typeof module !== 'undefined') module.exports = globalThis.HoiDapChoGui;
