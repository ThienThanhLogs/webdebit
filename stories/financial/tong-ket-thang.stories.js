import { expect } from 'storybook/test';
import { khungXong } from '../adapters/doi-khung.js';
import { soKhach } from '../adapters/so-khach.js';

const ready = async ({ canvasElement }) => { await khungXong(canvasElement); };
export default {
  title: '09 Financial Components/Tổng kết tháng',
  id: 'tong-ket-thang',
  argTypes: { thieuGia: { name: 'Chuyến chưa giá', control: { type: 'range', min: 0, max: 10 } }, thang: { name: 'Tháng', control: 'inline-radio', options: ['Tháng này', 'Tháng trước'] } },
  args: { thieuGia: 0, thang: 'Tháng này' },
  render: ({ thieuGia, thang }) => soKhach({ title: 'Tổng kết tháng', show: ['.month-stats', '.month-end'], height: 210, data: { thieuGia }, month: thang === 'Tháng trước' ? '2026-11' : '' }),
  parameters: { docs: { description: { component: 'ADAPTER: khối đối chiếu nợ tháng thật: nợ đầu tháng, phát sinh, đã thu, nợ cuối tháng. Màn rộng thì dòng Nợ cuối tháng đứng ở đầu thanh bảng chuyến. Số do sổ giả tính, cùng công thức cộng trừ, không phân bổ như máy chủ.' } } },
};
export const Current = { name: 'Tháng này', play: async ({ canvasElement }) => { const doc = await khungXong(canvasElement); await expect(doc.querySelector('.month-end').textContent).toContain('Nợ cuối tháng'); } };
export const Historical = { name: 'Tháng trước', args: { thang: 'Tháng trước' }, play: ready };
export const Provisional = { name: 'Có chuyến thiếu giá: tạm tính', args: { thieuGia: 2 }, play: async ({ canvasElement }) => { const doc = await khungXong(canvasElement); await expect(doc.querySelector('.month-end').textContent).toContain('tạm tính'); } };
export const BookTotal = { name: 'Nợ hiện tại ở đầu sổ', render: () => soKhach({ title: 'Đầu sổ', show: ['.book-head'], height: 80 }), parameters: { controls: { disable: true } }, play: ready };
export const Payments = { name: 'Phiếu thu của tháng', render: () => soKhach({ title: 'Phiếu thu', show: ['.pay-block'], height: 260, month: '2026-11' }), parameters: { controls: { disable: true } }, play: ready };
