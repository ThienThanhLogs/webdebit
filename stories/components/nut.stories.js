import { expect, fn, userEvent, within } from 'storybook/test';
import { el } from '../adapters/dung-html.js';

const KIEU = { 'Chính': 'is-primary', 'Phụ': '', 'Nhẹ': 'is-quiet', 'Nguy hiểm': 'is-danger' };
function nut({ chu, kieu, tat, dangGhi, onClick }) {
  const node = el(`<button type="button" class="${['cn-btn', KIEU[kieu]].filter(Boolean).join(' ')}"></button>`);
  node.textContent = dangGhi ? 'Đang ghi' : chu;
  node.disabled = tat || dangGhi;
  if (onClick) node.addEventListener('click', onClick);
  return node;
}

export default {
  title: '02 Actions/Nút',
  id: 'nut',
  render: nut,
  argTypes: { chu: { name: 'Chữ' }, kieu: { name: 'Kiểu', control: 'inline-radio', options: Object.keys(KIEU) }, tat: { name: 'Tắt' },
    dangGhi: { name: 'Đang ghi', description: 'Web không có vòng xoay trong nút: nút tắt và đổi chữ.' } },
  args: { chu: 'Ghi phiếu thu', kieu: 'Chính', tat: false, dangGhi: false },
  parameters: { docs: { description: { component: 'Lớp `cn-btn` trong `cong-no-thanh-phan.css`. Một cỡ: cao 40px, điện thoại 44px. Mỗi khung một nút chính.' } } },
};

export const Primary = { name: 'Chính' };
export const Secondary = { name: 'Phụ', args: { kieu: 'Phụ', chu: 'Sửa lại' } };
export const Ghost = { name: 'Nhẹ', args: { kieu: 'Nhẹ', chu: 'Đóng' } };
export const Destructive = { name: 'Nguy hiểm', args: { kieu: 'Nguy hiểm', chu: 'Xóa dòng' } };
export const Loading = { name: 'Đang ghi', args: { dangGhi: true } };
export const LongContent = { name: 'Chữ dài', args: { chu: 'Ghi phiếu thu cho cả ba tháng còn nợ' } };
export const Disabled = { name: 'Tắt', args: { tat: true },
  play: async ({ canvasElement }) => { await expect(within(canvasElement).getByRole('button')).toBeDisabled(); } };
export const Keyboard = { name: 'Bấm bằng phím', args: { onClick: fn() }, parameters: { controls: { disable: true } },
  play: async ({ canvasElement, args }) => {
    const button = within(canvasElement).getByRole('button');
    args.onClick.mockClear();
    button.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    await expect(args.onClick).toHaveBeenCalledTimes(2);
  } };
