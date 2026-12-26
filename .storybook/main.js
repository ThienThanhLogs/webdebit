// Storybook của HTH: hạ tầng phát triển, chạy ở máy dev. Không nằm trong cong-no-web-handoff/ nên không vào gói release
// (scripts/deploy/release-paths.txt chỉ lấy theo danh sách cho phép). Cách dùng: docs/storybook/README.md.
import { manThat } from './man-that.js';

export default {
  framework: { name: '@storybook/html-vite', options: {} },
  stories: ['../stories/**/*.mdx', '../stories/**/*.stories.js'],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y'],
  // Ẩn ô mời trong cột trái (có bước đăng Storybook lên dịch vụ ngoài).
  features: { sidebarOnboardingChecklist: false },
  // Storybook 11 đọc thứ tự cột trái ở đây, không còn ở preview.js. Tiêu đề đã đánh số 00..11 nên xếp theo chữ là đúng.
  storySorts: [{ method: 'alphabetical' }],
  // Không gửi số liệu sử dụng và không hỏi tin mới từ máy chủ của Storybook.
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  viteFinal: config => ({ ...config, plugins: [...(config.plugins ?? []), manThat()] }),
};
