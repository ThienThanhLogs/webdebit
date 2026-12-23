#!/usr/bin/env node
'use strict';
// THEO-DOI-01 mục 9: dựng bản bấm thử một trang (giao diện thật + dữ liệu giả) và chụp ảnh Trước/Sau cho thẻ việc.
//
//   node cong-no-web-handoff/preview/ban-thu.js --trang theo-doi-viec.html \
//        --du-lieu cong-no-web-handoff/preview/ban-thu-du-lieu/theo-doi-viec.js \
//        [--tu origin/main] [--ra ban-thu.html] [--anh sau.png] [--kich 1280x720] [--bam "<selector>"]... [--cho "<selector>"]
//
// Đọc trang trong preview/ (hoặc của nhánh git `--tu`, để chụp ảnh "Trước" bằng đúng dữ liệu giả), nhúng mọi CSS/JS vào một
// file HTML, chèn ban-thu-shim.js và file dữ liệu giả trước mọi script. `--ra` ghi file để đưa lên hao (`the_viec.py tep`);
// `--anh` mở bản đó trong Chromium không giao diện, dưới đúng CSP hộp cát máy chủ sẽ gửi, bấm lần lượt các `--bam`, rồi chụp
// khung nhìn. Không ra mạng: lượt nào ngoài trang bản thử bị chặn và in cảnh báo. Chỉ dùng dữ liệu giả.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const PREVIEW = __dirname;
const ROOT = path.resolve(PREVIEW, '..', '..');
const MAX_BYTES = 5 * 1024 * 1024;
const ORIGIN = 'https://ban-thu.test';

// CSP hộp cát lấy từ chính mã máy chủ, để bản chụp chạy đúng điều kiện như trên hao.
function sandboxCsp() {
  const source = fs.readFileSync(path.join(PREVIEW, '..', 'web', 'v7_theo_doi_tep.py'), 'utf8');
  const block = /SANDBOX_CSP = \(([\s\S]*?)\)\n/.exec(source);
  if (!block) throw new Error('Không đọc được SANDBOX_CSP trong v7_theo_doi_tep.py.');
  return [...block[1].matchAll(/"([^"]*)"/g)].map(m => m[1]).join('');
}

function reader(ref, files) {
  if (!ref) return name => files[name] ?? fs.readFileSync(path.join(PREVIEW, name), 'utf8');
  return name => execFileSync('git', ['show', `${ref}:cong-no-web-handoff/preview/${name}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
}

// Chữ đặt trong <script>/<style>: không để chuỗi bên trong đóng thẻ sớm.
const scriptText = code => code.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const inlineScript = code => `<script>\n${scriptText(code)}\n</script>`;
const inlineStyle = css => `<style>\n${css.replace(/<\/style/gi, '<\\/style')}\n</style>`;

// `files`: nội dung thay cho file trên đĩa (tên → chữ), để xem gói Sổ khách vừa gộp mà không ghi đè file gói.
function build({ page, data, ref, files = {} }) {
  const read = reader(ref, files);
  let html = read(page);
  const own = name => !/^(?:[a-z]+:)?\/\//i.test(name) && !name.startsWith('data:');
  html = html.replace(/<link\s+rel="stylesheet"\s+href="([^"]+)"\s*\/?>/g, (all, name) => (own(name) ? inlineStyle(read(name)) : all));
  // Chỉ thay thẻ mở <script src="…">: thẻ đóng có sẵn ngay sau nó trong trang đóng luôn đoạn mã nhúng.
  html = html.replace(/<script\s+src="([^"]+)"\s*>/gi, (all, name) => (own(name) ? `<script>\n${scriptText(read(name))}\n` : all));
  const head = /<meta charset="utf-8">/i;
  if (!head.test(html)) throw new Error(`${page} không có <meta charset="utf-8">.`);
  const shim = fs.readFileSync(path.join(PREVIEW, 'ban-thu-shim.js'), 'utf8');
  return html.replace(head, match => `${match}\n${inlineScript(shim)}\n${inlineScript(data)}`);
}

async function shoot(html, { out, size, clicks, wait }) {
  const { chromium } = require('playwright');
  const [width, height] = size.split('x').map(Number);
  const browser = await chromium.launch({ headless: true });
  const problems = [];
  try {
    const page = await browser.newPage({ viewport: { width, height }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
    page.on('pageerror', error => problems.push(`Lỗi trong trang: ${error.message}`));
    await page.route('**/*', route => {
      if (route.request().url() === `${ORIGIN}/`) {
        return route.fulfill({ status: 200, body: html, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': sandboxCsp() } });
      }
      problems.push(`Chặn lượt mạng ngoài bản thử: ${route.request().url()}`);
      return route.abort();
    });
    await page.goto(`${ORIGIN}/`);
    if (wait) await page.waitForSelector(wait, { timeout: 5000 });
    await page.waitForTimeout(300);
    for (const selector of clicks) {
      await page.click(selector, { timeout: 5000 });
      await page.waitForTimeout(300);
    }
    await page.screenshot({ path: out });
  } finally {
    await browser.close();
  }
  return problems;
}

function args(argv) {
  const out = { bam: [] };
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i].replace(/^--/, '');
    if (!['trang', 'du-lieu', 'tu', 'ra', 'anh', 'kich', 'bam', 'cho'].includes(key) || argv[i + 1] == null) throw new Error(`Tham số lạ: ${argv[i]}`);
    if (key === 'bam') out.bam.push(argv[i + 1]);
    else out[key] = argv[i + 1];
  }
  if (!out.trang || !out['du-lieu'] || (!out.ra && !out.anh)) throw new Error('Cần --trang, --du-lieu và ít nhất một trong --ra, --anh.');
  return out;
}

async function main() {
  const opt = args(process.argv.slice(2));
  const html = build({ page: opt.trang, data: fs.readFileSync(opt['du-lieu'], 'utf8'), ref: opt.tu });
  const bytes = Buffer.byteLength(html);
  if (bytes > MAX_BYTES) throw new Error(`Bản thử ${Math.round(bytes / 1024)} KB, máy chủ chỉ nhận tối đa 5 MB.`);
  if (opt.ra) {
    fs.writeFileSync(opt.ra, html);
    console.log(`Đã ghi bản thử ${opt.ra} (${Math.round(bytes / 1024)} KB).`);
  }
  if (opt.anh) {
    const problems = await shoot(html, { out: opt.anh, size: opt.kich || '1280x720', clicks: opt.bam, wait: opt.cho });
    problems.forEach(line => console.warn(line));
    console.log(`Đã chụp ${opt.anh}${opt.tu ? ` (bản ${opt.tu})` : ''}.`);
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = { build, sandboxCsp, ORIGIN };
