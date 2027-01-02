import { expect, userEvent, waitFor } from 'storybook/test';
import { khungXong } from '../adapters/doi-khung.js';
import { soKhach } from '../adapters/so-khach.js';

export default {
  title: '05 Navigation/Chọn tháng',
  id: 'chon-thang',
  argTypes: { thangCu: { name: 'Số tháng cũ', control: { type: 'range', min: 0, max: 30 } } },
  args: { thangCu: 4 },
  render: ({ thangCu }) => soKhach({ title: 'Chọn tháng', show: ['.month-chips'], height: 72, data: { thangCu } }),
  parameters: { docs: { description: { component: 'ADAPTER: thanh tháng thật của Sổ khách (`so-khach-v7-month-ui.js`), nhóm theo năm; sổ dài thì năm cũ tự thu gọn.' } } },
};
export const Default = { name: 'Tháng hiện tại', play: async ({ canvasElement }) => {
  const doc = await khungXong(canvasElement);
  await expect(doc.querySelector('.month-chip.on').textContent).toContain('T12');
} };
export const LongBook = { name: 'Sổ hơn 16 tháng', args: { thangCu: 26 }, play: async ({ canvasElement }) => {
  const doc = await khungXong(canvasElement);
  await expect(doc.querySelectorAll('.month-group.collapsed').length).toBeGreaterThan(0);
} };
export const OtherMonth = { name: 'Sang tháng trước rồi về', play: async ({ canvasElement }) => {
  const doc = await khungXong(canvasElement);
  await userEvent.click(doc.querySelector('.month-chip:nth-last-of-type(2)'));
  await waitFor(() => expect(doc.querySelector('.month-chip.on:not(.now)')).not.toBeNull());
  await userEvent.click(doc.querySelector('.month-chip.now'));
  await waitFor(() => expect(doc.querySelector('.month-chip.on.now')).not.toBeNull());
} };
export const CollapsedYear = { name: 'Thu gọn năm', play: async ({ canvasElement }) => {
  const doc = await khungXong(canvasElement);
  await userEvent.click(doc.querySelector('.month-year'));
  await expect(doc.querySelector('.month-year')).toHaveAttribute('aria-expanded', 'false');
} };
