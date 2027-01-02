import { expect, userEvent, waitFor } from 'storybook/test';
import { khungXong } from '../adapters/doi-khung.js';
import { soKhach } from '../adapters/so-khach.js';

export default {
  title: '10 Business Patterns/Việc cần xem',
  id: 'viec-can-xem',
  parameters: { controls: { disable: true }, docs: { description: { component: 'ADAPTER: luồng thật của Sổ khách trên sổ giả.' } } },
};
export const MissingPrice = { name: 'Chuyến chưa giá', render: () => soKhach({ title: 'Chuyến chưa giá', height: 560, data: { them: 2, thieuGia: 2 } }), play: async ({ canvasElement }) => {
  const doc = await khungXong(canvasElement);
  const added = [...doc.querySelectorAll('.trip-list tr')].filter(row => row.textContent.includes('DEMU2'));
  await expect(added.filter(row => row.querySelector('td.missing')).length).toBe(2);
} };
export const PendingSurcharge = { name: 'Phụ phí chờ xem', render: () => soKhach({ title: 'Phụ phí chờ xem', height: 560, month: '2026-11' }), play: async ({ canvasElement }) => {
  const doc = await khungXong(canvasElement);
  await waitFor(() => expect(doc.querySelector('.ps-mark')).not.toBeNull());
} };
export const PaymentEntry = { name: 'Ghi phiếu thu', render: () => soKhach({ title: 'Ghi phiếu thu', height: 640 }), play: async ({ canvasElement }) => {
  const doc = await khungXong(canvasElement);
  const button = [...doc.querySelectorAll('button')].find(node => node.textContent.trim().includes('Ghi phiếu thu'));
  await userEvent.click(button);
  await waitFor(() => expect(doc.activeElement.matches('input,select')).toBe(true));
} };
