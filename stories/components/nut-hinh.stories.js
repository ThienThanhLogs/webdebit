import { expect, userEvent } from 'storybook/test';
import { khungXong } from '../adapters/doi-khung.js';
import { soKhach } from '../adapters/so-khach.js';

const ready = async ({ canvasElement }) => { await khungXong(canvasElement); };
export default {
  title: '02 Actions/Nút chỉ có hình',
  id: 'nut-hinh',
  parameters: { controls: { disable: true }, docs: { description: { component: 'ADAPTER: nút thật của Sổ khách, mở trong khung riêng. Chưa có lớp chung cho nút hình: mỗi chỗ một lớp (`.trip-toolbar`, `.debit-open`, `.row-more`).' } } },
};

export const Toolbar = { name: 'Thanh bảng chuyến', render: () => soKhach({ title: 'Thanh bảng chuyến', show: ['.trip-toolbar'], height: 130 }), play: ready };
export const ViewSwitch = { name: 'Chọn một trong hai: Đối soát, Chi tiết', render: () => soKhach({ title: 'Kiểu bảng', show: ['.trip-view'], height: 90 }), play: ready };
export const RowMore = { name: 'Việc của dòng', render: () => soKhach({ title: 'Nút việc của dòng', show: ['.trip-list'], height: 260 }),
  play: async ({ canvasElement }) => {
    const doc = await khungXong(canvasElement);
    await userEvent.click(doc.querySelector('.trip-list .row-more'));
    await expect(doc.querySelector('.cn-menu').textContent).toContain('Xóa chuyến');
  } };
