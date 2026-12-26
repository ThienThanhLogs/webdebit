// Giờ cố định cho màn thật trong Storybook (script thường, chạy trước mọi script của trang): dữ liệu giả tính tháng theo Date.now(),
// để trôi theo ngày mở thì ảnh chuẩn đỏ mỗi khi sang ngày mới. 15:00 ngày 16/12/2026 giờ Việt Nam, cùng ngày với bộ quét bố cục.
(() => {
  'use strict';
  const NOW = Date.parse('2026-12-16T08:00:00.000Z');
  const RealDate = Date;
  window.Date = class extends RealDate {
    constructor(...args) { if (args.length) super(...args); else super(NOW); }
    static now() { return NOW; }
  };
})();
