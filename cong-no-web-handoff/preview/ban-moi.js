/* Báo tab đang chạy giao diện cũ (BAN-MOI-01, specs/v7-ban-moi.md).
 * Máy chủ gắn mã bản giao diện vào <html data-ban="…"> lúc trả trang và vào header X-Ban-Web của mọi phản hồi
 * (web/v7_ban_web.py). File này bọc fetch: phản hồi nào mang mã khác mã của trang, tức đã có lượt deploy đổi giao diện sau
 * khi tab mở, thì hiện băng nhỏ ở góc dưới bên trái kèm nút "Tải lại trang". Trang có nhịp gửi "ai đang xem" 10 giây một
 * lần nên băng hiện trong vòng chừng ấy; trang không có nhịp đó thì hiện ở lần gọi máy chủ kế tiếp.
 * Không tự tải lại (mất chữ đang gõ), không lấy tiêu điểm. Bấm × thì ẩn tới khi có bản mới nữa.
 * Trang không có data-ban (bản thử, file tĩnh, máy chủ cũ) thì file không làm gì.
 * Nạp ngay sau cong-no-net.js, trước script của trang, để mọi lần gọi sau đó đều đi qua bản bọc. */
(() => {
  'use strict';
  const page = typeof document === 'object' ? document.documentElement?.dataset?.ban : '';
  const original = globalThis.fetch;
  if (!page || typeof original !== 'function') return;
  const HEADER = 'X-Ban-Web';
  // Mũi tên vòng theo bộ Lucide "refresh-cw" và dấu ×, giấy phép ISC.
  const svg = paths => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const ICON = svg('<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>');
  let bar = null, closed = '';

  function show(server) {
    if (!document.body) return;
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'ban-moi';
      bar.setAttribute('role', 'status');
      bar.innerHTML = `<span class="ban-moi-icon">${ICON}</span>`
        + '<p class="ban-moi-text">Web vừa có bản mới. Lưu việc đang làm rồi tải lại trang.</p>'
        + '<button type="button" class="ban-moi-tai">Tải lại trang</button>'
        + `<button type="button" class="ban-moi-dong" aria-label="Để sau" title="Để sau">${svg('<path d="M6 6l12 12M18 6 6 18"/>')}</button>`;
      bar.querySelector('.ban-moi-tai').addEventListener('click', () => location.reload());
      bar.querySelector('.ban-moi-dong').addEventListener('click', () => { closed = bar.dataset.server; bar.hidden = true; });
      document.body.append(bar);
    }
    bar.dataset.server = server;
    bar.hidden = false;
  }

  function check(response) {
    const server = response?.headers?.get?.(HEADER);
    if (!server || server === page || server === closed) return;
    show(server);
  }

  globalThis.fetch = function fetch(...args) {
    return original.apply(globalThis, args).then(response => {
      try { check(response); } catch { /* chỉ là báo, không làm hỏng lời gọi */ }
      return response;
    });
  };
})();
