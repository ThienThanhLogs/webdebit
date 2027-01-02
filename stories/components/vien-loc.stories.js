import { expect, userEvent, within } from 'storybook/test';
import { el } from '../adapters/dung-html.js';

const esc = value => CongNoFormat.esc(value);
export default {
  title: '02 Actions/Viên lọc',
  id: 'vien-loc',
  argTypes: { chu: { name: 'Chữ' }, dem: { name: 'Số đếm', control: { type: 'number', min: 0 } }, chon: { name: 'Đang chọn' }, gap: { name: 'Số đếm gấp' } },
  args: { chu: 'Quá hạn', dem: 12, chon: false, gap: true },
  render: ({ chu, dem, chon, gap }) => {
    const chip = el(`<button type="button" class="cn-chip" aria-pressed="${chon}">${esc(chu)} <span class="cn-count${gap ? ' is-alert' : ''}">${esc(dem)}</span></button>`);
    chip.addEventListener('click', () => chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true')));
    return chip;
  },
  parameters: { docs: { description: { component: 'Lớp `cn-chip`, trạng thái chọn nằm ở `aria-pressed`.' } } },
};
export const Default = { name: 'Bấm để chọn', play: async ({ canvasElement }) => {
  const chip = within(canvasElement).getByRole('button');
  await userEvent.click(chip);
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(chip);
} };
export const Selected = { name: 'Đang chọn', args: { chon: true, gap: false } };
export const Applied = { name: 'Đang lọc, bỏ bằng ✕', parameters: { controls: { disable: true } }, render: () => {
  const chips = el('<div class="cn-chips"><span class="cn-chip is-applied">Quá hạn<button type="button" class="cn-chip-x" aria-label="Bỏ lọc Quá hạn">✕</button></span></div>');
  chips.querySelector('button').addEventListener('click', () => chips.replaceChildren('Đã bỏ lọc'));
  return chips;
} };
