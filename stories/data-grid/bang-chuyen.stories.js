import { expect, userEvent, waitFor } from 'storybook/test';
import { khungXong } from '../adapters/doi-khung.js';
import { soKhach } from '../adapters/so-khach.js';

export default {
  title: '08 Data Grid/Bảng chuyến Sổ khách',
  id: 'bang-chuyen',
  argTypes: { them: { name: 'Số chuyến thêm', control: { type: 'range', min: 0, max: 40 } }, thieuGia: { name: 'Chuyến chưa giá', control: { type: 'range', min: 0, max: 10 } },
    tenDai: { name: 'Nơi đến dài' }, vaiTro: { name: 'Người mở', control: 'inline-radio', options: ['Quản lý', 'Người thường'] } },
  args: { them: 6, thieuGia: 1, tenDai: false, vaiTro: 'Quản lý' },
  render: ({ them, thieuGia, tenDai, vaiTro }) => soKhach({ title: 'Bảng chuyến', show: ['.ledger-head', '.trip-list', '.subtotal'], ready: '.trip-list', height: 460,
    data: { them, thieuGia, tenDai, vaiTro: vaiTro === 'Quản lý' ? '' : 'user' } }),
  parameters: { docs: { description: { component: 'ADAPTER: bảng chuyến thật với đầu cột, dòng cộng, menu cột, sửa tại ô. Sửa đơn giá ghi vào sổ giả trong bộ nhớ, tải lại là mất.' } } },
};
// Đếm dòng story thêm (số cont DEMU2…), không đếm dòng có sẵn của sổ giả: sổ giả đổi thì story không gãy.
const themVao = doc => [...doc.querySelectorAll('.trip-list tr')].filter(row => row.textContent.includes('DEMU2'));
export const Default = { name: 'Nhiều dòng', play: async ({ canvasElement, args }) => {
  const doc = await khungXong(canvasElement);
  await expect(themVao(doc).length).toBe(args.them + args.thieuGia);
} };
export const LongContent = { name: 'Chữ dài bị cắt', args: { tenDai: true }, play: async ({ canvasElement }) => { await khungXong(canvasElement); } };
// Sửa trên chuyến thiếu giá có sẵn của sổ giả: dòng story thêm chỉ để xem (stories/fixtures/so-khach-tuy-chon.js).
export const EditPrice = { name: 'Sửa đơn giá tại ô', args: { them: 0, thieuGia: 0 }, play: async ({ canvasElement }) => {
  const doc = await khungXong(canvasElement);
  await userEvent.click(doc.querySelector('td.missing[data-field="unit_price_vnd"]'));
  await waitFor(() => expect(doc.querySelector('.trip-list input.money-input')).not.toBeNull());
  await userEvent.type(doc.querySelector('.trip-list input.money-input'), '11.500.000{Enter}');
  await waitFor(() => expect(doc.querySelector('.trip-list td.missing')).toBeNull());
} };
export const HideColumn = { name: 'Ẩn cột: hỏi trước', play: async ({ canvasElement }) => {
  const doc = await khungXong(canvasElement);
  await userEvent.click(doc.querySelector('.fee-col-menu'));
  await userEvent.click(doc.querySelector('.cn-menu-item[data-act="hide"]'));
  await expect(doc.querySelector('.cn-dialog')).not.toBeNull();
} };
