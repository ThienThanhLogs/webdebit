/* Phần nghĩ của bot trên trang Hỏi đáp (HOI-MAN-01 mục 6, specs/hoi-web.md mục Phần nghĩ): bản tóm tắt chữ nghĩ của model, xen
 * giữa các bước tra như khung chat của Claude Code. Máy chủ gửi từng đoạn { sau, chu }: `sau` là số bước đã có lúc đoạn về, nên đoạn
 * đứng sau bước thứ `sau`. Bộ não đã che số trong chữ (•••) vì chữ nghĩ không qua bộ kiểm số; số đúng ở câu trả lời.
 *
 * Đoạn đã qua `HoiDapChung.cleanThinks` (đúng khuôn, theo thứ tự `sau`). `rows` xếp bước và đoạn nghĩ thành các dòng: đoạn liền
 * nhau (không bước nào xen) gộp một khối, bước liền nhau trùng tên gộp "×N" (không gộp qua một khối nghĩ). Trang vẽ dòng bằng
 * textContent. Không ghi gì. */
globalThis.HoiDapNghi = (() => {
  'use strict';
  const MASK = '•••';
  const NOTE = 'Số trong phần nghĩ được che (•••), số đúng ở câu trả lời.';

  // Dòng của danh sách: { loai: 'buoc', ten, lan } hay { loai: 'nghi', chu }.
  function rows(names, thinks) {
    const out = [];
    const think = chu => {
      const last = out.at(-1);
      if (last?.loai === 'nghi') last.chu += `\n\n${chu}`;
      else out.push({ loai: 'nghi', chu });
    };
    const step = ten => {
      const last = out.at(-1);
      if (last?.loai === 'buoc' && last.ten === ten) last.lan += 1;
      else out.push({ loai: 'buoc', ten, lan: 1 });
    };
    let next = 0;
    names.forEach((name, index) => {
      while (next < thinks.length && thinks[next].sau <= index) think(thinks[next++].chu);
      step(name);
    });
    while (next < thinks.length) think(thinks[next++].chu);
    return out;
  }

  const masked = thinks => thinks.some(item => item.chu.includes(MASK));

  return { rows, masked, MASK, NOTE };
})();
if (typeof module !== 'undefined') module.exports = globalThis.HoiDapNghi;
