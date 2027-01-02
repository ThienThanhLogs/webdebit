import { el } from '../adapters/dung-html.js';

export default {
  title: '04 Data Display/Số đếm',
  id: 'so-dem',
  argTypes: { so: { name: 'Số', control: { type: 'number', min: 0 } }, gap: { name: 'Gấp' } },
  args: { so: 7, gap: false },
  render: ({ so, gap }) => el(`<span class="cn-count${gap ? ' is-alert' : ''}">${CongNoFormat.esc(so)}</span>`),
  parameters: { docs: { description: { component: 'Badge, lớp `cn-count`. Chỉ chứa số; nền đỏ dành cho việc gấp.' } } },
};
export const Default = { name: 'Thường' };
export const Zero = { name: 'Bằng 0', args: { so: 0 } };
export const Large = { name: 'Nhiều chữ số', args: { so: 1280 } };
export const Alert = { name: 'Gấp', args: { so: 3, gap: true } };
