import { el } from '../adapters/dung-html.js';
import { BO_GOC, chuaGhiVaiTro, demGiaTri, diemGay, giaTri, lechNhau, NHOM_MAU, NHOM_NGHIA, THEME, TOKENS } from './token.js';

export default {
  title: '01 Foundations/Token',
  id: 'token',
  parameters: { controls: { disable: true }, docs: { description: { component: 'Đọc thẳng từ CSS đang chạy: tên, giá trị, file khai và số chỗ dùng không chép tay. Đổi token trong `cong-no-theme.css` là trang này đổi theo.' } } },
};

const esc = value => CongNoFormat.esc(value);
const token = name => TOKENS.find(item => item.name === name);
const trang = (...parts) => el(`<div class="sb-trang">${parts.join('')}</div>`);
const o = (name, role, show) => {
  const item = token(name);
  return `<div class="sb-o">${show}<code>${esc(name)}</code><b>${esc(giaTri(name))}</b><span>${esc(role)}</span>`
    + `<span class="sb-phu">${item ? `Dùng ${item.uses} chỗ · ${esc(item.sources.map(source => source.file).join(', '))}` : 'Token này không còn trong CSS'}</span></div>`;
};
const mau = groups => trang(...groups.map(([title, roles]) => `<h2>${esc(title)}</h2><div class="sb-luoi">${Object.entries(roles)
  .map(([name, role]) => o(name, role, `<div class="sb-mau" style="background:var(${name})"></div>`)).join('')}</div>`));
const bangDem = (rows, head) => `<table class="cn-table"><thead><tr><th>${head}</th><th class="cn-money">Số lần</th></tr></thead><tbody>${rows
  .map(([value, count]) => `<tr><td>${esc(value)}</td><td class="cn-money">${count}</td></tr>`).join('')}</tbody></table>`;

export const Colors = { name: 'Màu', render: () => mau(NHOM_MAU) };
export const SemanticColors = { name: 'Màu theo nghĩa', render: () => mau(NHOM_NGHIA) };

const CO_CHU = [[28, 'Số lớn nhất của màn'], [22, 'Tiêu đề trang'], [18, 'Tiêu đề hộp thoại'], [16, 'Tiêu đề thẻ, số trong Sổ khách'], [15, 'Thân chữ'], [14, 'Ô bảng, nhãn'], [13, 'Nhãn trạng thái, số đếm']];
const DO_DAM = [[400, 'Thân chữ, ô bảng'], [600, 'Nhãn, nút, đầu cột'], [700, 'Tiêu đề, dòng cộng'], [800, 'Số lớn nhất của màn']];
export const Typography = { name: 'Chữ và số', render: () => trang(
  `<p>Phông: ${esc(getComputedStyle(document.body).fontFamily)}</p>`,
  ...CO_CHU.map(([size, role]) => `<div class="cn-pair"><span style="font-size:${size}px">Công nợ tháng 12, Khách mẫu</span><span class="sb-phu">${size}px · ${role}</span></div>`),
  '<h2>Độ đậm</h2>',
  ...DO_DAM.map(([weight, role]) => `<div class="cn-pair"><span style="font-weight:${weight}">Còn phải thu 48.500.000 đ</span><span class="sb-phu">${weight} · ${role}</span></div>`),
  '<h2>Số</h2><p>Lớp cn-money bật chữ số rộng bằng nhau nên các hàng thẳng cột.</p>',
  `<table class="cn-table" style="width:auto"><tbody>${['1111111', '48500000', '-1250000', '0', null].map(value => `<tr>${CongNoFormat.moneyHtml(value, { tag: 'td' })}</tr>`).join('')}</tbody></table>`) };

export const Spacing = { name: 'Khoảng cách', render: () => trang(
  '<p>Web chưa có token khoảng cách. Nhịp quy ước trong DESIGN.md là 4, 8, 12, 16, 20.</p>',
  ...[4, 8, 12, 16, 20].map(size => `<div class="sb-hang"><code>${size}px</code><div style="width:${size * 8}px;height:${size}px;background:var(--accent-ink)"></div></div>`),
  '<h2>Giá trị gap đang viết trong CSS</h2>', bangDem(demGiaTri('gap').slice(0, 14), 'gap')) };

export const BorderRadius = { name: 'Viền, bo góc, bóng, tiêu điểm', render: () => trang(
  '<h2>Bo góc</h2>', `<div class="sb-luoi">${Object.entries(BO_GOC).map(([name, role]) => o(name, role, `<div class="sb-mau" style="border-radius:var(${name})"></div>`)).join('')}</div>`,
  '<h2>Viền</h2>', `<div class="sb-luoi">${['--line', '--line-soft', '--control-line'].map(name => o(name, 'Viền 1px', `<div class="sb-mau" style="border-color:var(${name})"></div>`)).join('')}</div>`,
  '<h2>Bóng</h2>', `<div class="sb-luoi">${o('--shadow', 'Thẻ', '<div class="sb-mau" style="box-shadow:var(--shadow)"></div>')}</div>`,
  '<h2>Viền tiêu điểm</h2><p>Bấm Tab để thấy viền thật.</p><div class="sb-hang"><button type="button" class="cn-btn">Nút phụ</button><button type="button" class="cn-chip" aria-pressed="false">Viên lọc</button><input class="cn-input sb-cot" aria-label="Ô thử tiêu điểm"></div>') };

const HINH = ['left', 'right', 'hide', 'remove', 'share', 'settings', 'plus', 'edit', 'trash', 'void'];
export const Icons = { name: 'Biểu tượng', render: () => {
  // Hình nằm kín trong cong-no-menu.js: mở một menu thật rồi đọc hình ra, không chép đường vẽ.
  const anchor = document.body.appendChild(document.createElement('button'));
  CongNoMenu.open({ name: 'Đọc hình', opener: () => anchor, groups: [{ items: HINH.map(icon => ({ label: icon, icon })) }] });
  const icons = [...document.querySelectorAll('.cn-menu-icon')].map(icon => icon.outerHTML);
  CongNoMenu.close(false);
  anchor.remove();
  return trang('<p>Hình của menu chung. Các hình khác đang viết thẳng trong từng màn, chưa có bộ chung.</p>',
    `<div class="sb-luoi">${HINH.map((name, index) => `<div class="sb-o">${icons[index]}<code>${name}</code></div>`).join('')}</div>`);
} };

export const Layers = { name: 'Điểm gãy, lớp nổi, chuyển động', render: () => trang(
  '<h2>Điểm gãy</h2><p>Bộ chung: 760 điện thoại, 1100 máy tính bảng, 1600 màn rộng.</p>', bangDem(diemGay(), '@media'),
  '<h2>z-index</h2><p>Chưa có token.</p>', bangDem(demGiaTri('z-index'), 'z-index'),
  '<h2>Chuyển động</h2><p>Chưa có token.</p>', bangDem(demGiaTri('transition').slice(0, 10), 'transition')) };

const bang = (title, list) => `<h2>${title} (${list.length})</h2><table class="cn-table"><thead><tr><th>Token</th><th>Khai ở</th></tr></thead><tbody>${list
  .map(item => `<tr><td><code>${esc(item.name)}</code></td><td>${item.sources.map(source => `${esc(source.file)}: <b>${esc(source.value)}</b>`).join('<br>')}</td></tr>`).join('')}</tbody></table>`;
export const Audit = { name: 'Soát token', render: () => trang(
  '<p>Máy tự so mọi khối :root. Chỉ báo, chưa sửa.</p>',
  bang('Cùng tên, khác giá trị', lechNhau),
  bang('Khai lặp, cùng giá trị', TOKENS.filter(item => item.sources.length > 1 && !lechNhau.includes(item))),
  bang(`Token trong ${THEME} chưa ghi vai trò`, chuaGhiVaiTro)) };
