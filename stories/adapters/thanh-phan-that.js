// Nạp CSS và JS THẬT của thành phần dùng chung vào khung story, đúng thứ tự trang thật nạp. Không có bản chép nào ở đây.
//
// Các file JS của web là script thường (gán biến toàn cục, không export), nên đọc nguyên chữ bằng ?raw rồi chạy như thẻ <script>.
// Chỉ nạp file không gọi mạng và không tự đụng trang: cong-no-net.js, so-khach-v7-api.js, app-nav.js không bao giờ được thêm vào đây.
import themeCss from '../../cong-no-web-handoff/preview/cong-no-theme.css?raw';
import thanhPhanCss from '../../cong-no-web-handoff/preview/cong-no-thanh-phan.css?raw';
import thongBaoCss from '../../cong-no-web-handoff/preview/cong-no-thong-bao.css?raw';
import formatJs from '../../cong-no-web-handoff/preview/cong-no-format.js?raw';
import modalJs from '../../cong-no-web-handoff/preview/cong-no-modal.js?raw';
import menuJs from '../../cong-no-web-handoff/preview/cong-no-menu.js?raw';
import thanhPhanJs from '../../cong-no-web-handoff/preview/cong-no-thanh-phan.js?raw';
import thongBaoJs from '../../cong-no-web-handoff/preview/cong-no-thong-bao.js?raw';
import cotPhiMenuJs from '../../cong-no-web-handoff/preview/so-khach-v7-cot-phi-menu.js?raw';
import './storybook.css';

function add(tag, source, text) {
  const node = document.createElement(tag);
  node.dataset.nguon = source;
  node.textContent = text;
  document.head.append(node);
}
if (!document.querySelector('[data-nguon]')) {
  add('style', 'cong-no-theme.css', themeCss);
  add('style', 'cong-no-thanh-phan.css', thanhPhanCss);
  add('style', 'cong-no-thong-bao.css', thongBaoCss);
  add('script', 'cong-no-format.js', formatJs);
  add('script', 'cong-no-modal.js', modalJs);
  add('script', 'cong-no-menu.js', menuJs);
  add('script', 'cong-no-thanh-phan.js', thanhPhanJs);
  add('script', 'cong-no-thong-bao.js', thongBaoJs);
  add('script', 'so-khach-v7-cot-phi-menu.js', cotPhiMenuJs);
}
// Sửa file thật khi Storybook đang chạy: tải lại khung, vì script thường khai `const` toàn cục không chạy lần hai được.
if (import.meta.hot) import.meta.hot.accept(() => location.reload());
