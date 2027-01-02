// Plugin Vite: phục vụ MÀN THẬT của web (HTML, CSS, JS đang chạy) với dữ liệu giả, cho các story cần cả trang.
//
// Dùng lại đúng hàm `build` của bản bấm thử (preview/ban-thu.js) nên không có bản chép nào của màn trong Storybook: sửa màn thật
// thì story đổi theo. Trang dựng ra chỉ nói chuyện với lớp giả ban-thu-shim.js; thêm CSP `connect-src 'none'` để kể cả mã mới
// bỏ qua lớp giả cũng không gửi được gì.
//
// Đường dẫn: hth-man/<trang>.html, ở dev do middleware trả, ở bản build là file tĩnh.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PREVIEW = path.join(ROOT, 'cong-no-web-handoff', 'preview');
const FIXTURES = path.join(ROOT, 'stories', 'fixtures');
const require = createRequire(import.meta.url);

/** Trang được dựng: tên file trong preview/ → các file dữ liệu giả, chạy theo thứ tự trước mọi script của trang. */
const PAGES = {
  'so-khach-v7-live.html': [path.join(FIXTURES, 'dung-gio.js'), path.join(FIXTURES, 'so-khach-tuy-chon.js'), path.join(PREVIEW, 'ban-thu-du-lieu', 'so-khach-v7-live.js')],
};
const PREFIX = 'hth-man/';

export function dungTrang(page) {
  const { build, sandboxCsp } = require(path.join(PREVIEW, 'ban-thu.js'));
  const data = PAGES[page].map(file => fs.readFileSync(file, 'utf8')).join('\n;\n');
  // Hai chỉ thị này chỉ có tác dụng ở đầu thư HTTP; để trong <meta> thì trình duyệt báo lỗi ra console.
  const csp = sandboxCsp().split(';').map(part => part.trim()).filter(part => part && !/^(sandbox|frame-ancestors)\b/.test(part)).join('; ');
  return build({ page, data }).replace(/<meta charset="utf-8">/i, tag => `${tag}\n<meta http-equiv="Content-Security-Policy" content="${csp}">`);
}

export function manThat() {
  return {
    name: 'hth-man-that',
    configureServer(server) {
      server.watcher.add([PREVIEW, FIXTURES]);
      server.middlewares.use((request, response, next) => {
        const name = decodeURIComponent((request.url ?? '').split('?')[0]).split(PREFIX)[1];
        if (!name || !Object.hasOwn(PAGES, name)) return next();
        try {
          response.setHeader('Content-Type', 'text/html; charset=utf-8');
          response.setHeader('Cache-Control', 'no-store');
          response.end(dungTrang(name));
        } catch (error) { next(error); }
      });
    },
    generateBundle() {
      for (const page of Object.keys(PAGES)) this.emitFile({ type: 'asset', fileName: `${PREFIX}${page}`, source: dungTrang(page) });
    },
  };
}
