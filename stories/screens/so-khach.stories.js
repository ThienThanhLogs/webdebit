import { khungXong } from '../adapters/doi-khung.js';
import { soKhach } from '../adapters/so-khach.js';

export default {
  title: '11 Screens/Sổ khách',
  id: 'so-khach',
  argTypes: { them: { name: 'Số chuyến thêm', control: { type: 'range', min: 0, max: 60 } }, thieuGia: { name: 'Chuyến chưa giá', control: { type: 'range', min: 0, max: 10 } }, tenDai: { name: 'Tên khách dài' }, canhBao: { name: 'Có phụ phí chờ xem' } },
  args: { them: 10, thieuGia: 1, tenDai: false, canhBao: true },
  render: data => soKhach({ title: 'Sổ khách', height: 760, data }),
  play: async ({ canvasElement }) => { await khungXong(canvasElement); },
  parameters: { layout: 'fullscreen', docs: { description: { component: 'ADAPTER: màn Sổ khách đang chạy, nguyên cả trang, với sổ giả. Đây là giao diện hiện tại, không phải bản đề xuất ở PR 1101.' } } },
};
export const Current = { name: 'Hiện tại' };
export const Empty = { name: 'Ít chuyến, không cảnh báo', args: { them: 0, thieuGia: 0, canhBao: false } };
export const Dense = { name: 'Nhiều chuyến, tên dài', args: { them: 50, thieuGia: 4, tenDai: true } };
export const Phone = { name: 'Điện thoại', globals: { viewport: { value: 'm390', isRotated: false } } };
