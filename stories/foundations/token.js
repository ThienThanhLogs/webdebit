// Đọc token từ CSS đang chạy: tên, giá trị, file khai, số chỗ dùng đều lấy từ file thật lúc mở Storybook. Chỉ câu nói vai trò là
// viết tay, vì CSS không ghi vai trò theo từng biến; token chưa có câu vẫn hiện ở story "Soát token".
const files = import.meta.glob(['../../cong-no-web-handoff/preview/*.css', '!../../cong-no-web-handoff/preview/so-khach-v7-pack.css'], { query: '?raw', import: 'default', eager: true });
const CSS = Object.entries(files).map(([path, text]) => ({ file: path.split('/').at(-1), text: text.replace(/\/\*[\s\S]*?\*\//g, '') }));
export const THEME = 'cong-no-theme.css';

const rules = text => [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(match => ({ selector: match[1].trim(), body: match[2] }));
const declared = body => [...body.matchAll(/(?:^|[;\s])(--[\w-]+)\s*:\s*([^;]+)/g)].map(match => [match[1], match[2].trim()]);

/** Mọi token khai ở :root của mọi file: { name, uses, sources: [{ file, value }] }. */
export const TOKENS = (() => {
  const map = new Map();
  for (const { file, text } of CSS) {
    for (const rule of rules(text)) {
      if (!/(^|,)\s*:root\s*(,|$)/.test(rule.selector)) continue;
      for (const [name, value] of declared(rule.body)) {
        if (!map.has(name)) map.set(name, []);
        map.get(name).push({ file, value });
      }
    }
  }
  const uses = name => CSS.reduce((sum, { text }) => sum + text.split(new RegExp(`var\\(${name}(?![\\w-])`)).length - 1, 0);
  return [...map].map(([name, sources]) => ({ name, sources, uses: uses(name) }));
})();
export const themeTokens = TOKENS.filter(token => token.sources.some(source => source.file === THEME));
export const giaTri = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const tally = values => {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
};
/** Đếm giá trị của một thuộc tính trong toàn bộ CSS, nhiều nhất trước: [[giá trị, số lần]]. */
export const demGiaTri = prop => tally(CSS.flatMap(({ text }) => [...text.matchAll(new RegExp(`[;{\\s]${prop}\\s*:\\s*([^;}]+)`, 'g'))].map(match => match[1].trim())));
export const diemGay = () => tally(CSS.flatMap(({ text }) => [...text.matchAll(/@media[^{]*?\((max|min)-width:\s*(\d+)px\)/g)].map(match => `${match[1]}-width: ${match[2]}px`)));

export const NHOM_MAU = [
  ['Nền và viền', { '--page': 'Nền trang', '--surface': 'Nền thẻ, bảng, hộp', '--line': 'Viền thẻ, kẻ đầu bảng', '--line-soft': 'Kẻ giữa các dòng; nền nhãn trung tính', '--head': 'Nền đầu cột, đầu thẻ, dòng cộng', '--zebra': 'Nền dòng xen kẽ', '--scrim': 'Nền mờ sau hộp thoại', '--ask': 'Nền dòng hỏi tại chỗ' }],
  ['Chữ', { '--ink': 'Chữ chính, số tiền', '--ink-2': 'Nhãn, đầu cột', '--ink-3': 'Số 0, ô trống, khoản chưa tính' }],
  ['Nhấn', { '--accent': 'Viền tiêu điểm của trang', '--accent-ink': 'Nút chính, viên lọc đang chọn, link', '--accent-soft': 'Nền mục đang chọn' }],
  ['Nút và ô nhập', { '--control-line': 'Viền nút phụ, ô nhập', '--control-ink': 'Chữ nút phụ', '--control-hover': 'Nền khi rê chuột' }],
  ['Thanh điều hướng', { '--nav': 'Nền thanh điều hướng', '--nav-ink': 'Chữ mục chưa mở', '--nav-2': 'Nền ô tìm', '--nav-line': 'Viền ô tìm', '--nav-muted': 'Chữ gợi ý', '--nav-active': 'Vạch mục đang mở' }],
  ['Tuổi nợ và ô ma trận', { '--age-0': 'Tuổi nợ, bậc mới nhất', '--age-1': 'Bậc 1', '--age-2': 'Bậc 2', '--age-3': 'Bậc già nhất', '--heat-1': 'Ô ma trận nhạt nhất', '--heat-2': 'Bậc 2', '--heat-3': 'Bậc 3', '--heat-4': 'Bậc 4', '--heat-5': 'Bậc 5', '--heat-6': 'Ô ma trận đậm nhất' }],
];
export const NHOM_NGHIA = [
  ['Nghiêm trọng', { '--critical': 'Quá hạn, lỗi, nút xóa', '--critical-soft': 'Nền nhãn quá hạn', '--critical-line': 'Viền khung lỗi' }],
  ['Cần để ý', { '--warning': 'Chưa giá, nháp chưa ghi', '--warning-soft': 'Nền nhãn chưa giá', '--warning-line': 'Viền khung nháp' }],
  ['Tốt', { '--ok': 'Đã ghi, khớp', '--ok-soft': 'Nền nhãn đã ghi', '--ok-line': 'Viền khung khớp' }],
  ['Trả thừa', { '--credit': 'Khách trả thừa', '--credit-soft': 'Nền nhãn trả thừa' }],
];
export const BO_GOC = { '--radius': 'Thẻ, khung lớn', '--radius-control': 'Nút, ô nhập đứng cạnh nút', '--radius-lg': 'Hộp thoại, menu', '--radius-md': 'Khung phụ', '--radius-sm': 'Dải báo trong khung' };
const CO_VAI = new Set([...NHOM_MAU, ...NHOM_NGHIA].flatMap(([, roles]) => Object.keys(roles)).concat(Object.keys(BO_GOC), '--shadow'));
export const chuaGhiVaiTro = themeTokens.filter(token => !CO_VAI.has(token.name));
/** Cùng tên mà khác giá trị: chỗ dễ nhầm nhất khi gộp CSS. */
export const lechNhau = TOKENS.filter(token => new Set(token.sources.map(source => source.value)).size > 1);
