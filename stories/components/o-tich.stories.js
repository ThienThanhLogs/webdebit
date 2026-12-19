import { expect, userEvent } from 'storybook/test';
import { khungXong } from '../adapters/doi-khung.js';
import { soKhach } from '../adapters/so-khach.js';

export default {
  title: '03 Form Controls/Ô tích chọn dòng',
  id: 'o-tich',
  argTypes: { them: { name: 'Số chuyến thêm', control: { type: 'range', min: 0, max: 12 } } },
  args: { them: 3 },
  render: ({ them }) => soKhach({ title: 'Chọn dòng', show: ['.trip-list', '.row-bar'], ready: '.trip-list', height: 380, data: { them } }),
  parameters: { docs: { description: { component: 'ADAPTER: ô tích thật của Sổ khách (`.row-pick`). Tích một dòng thì thanh việc cho nhiều dòng hiện ra. Chưa có lớp chung cho ô tích.' } } },
};
export const Default = { name: 'Chưa tích', play: async ({ canvasElement }) => { await khungXong(canvasElement); } };
export const Selected = { name: 'Đã tích hai dòng', play: async ({ canvasElement }) => {
  const doc = await khungXong(canvasElement);
  for (const index of [0, 1]) await userEvent.click(doc.querySelectorAll('.row-pick')[index]);
  await expect(doc.querySelector('.row-bar').textContent).toContain('Đã chọn 2 dòng');
} };
