import { expect, userEvent, within } from 'storybook/test';
import { el } from '../adapters/dung-html.js';

export default {
  title: '06 Feedback/Thông báo nổi',
  id: 'thong-bao',
  argTypes: { cau: { name: 'Câu báo', description: 'Loại thông báo tự suy từ câu: "Đã …" là xong, "Không … được" là lỗi' }, hoanTac: { name: 'Có Hoàn tác' } },
  args: { cau: 'Đã ghi phiếu thu.', hoanTac: false },
  render: ({ cau, hoanTac }) => {
    CongNoThongBao.hide();
    const box = el('<div><button type="button" class="cn-btn">Hiện thông báo</button><p class="sb-ket-qua"></p></div>');
    const undo = { action: { label: 'Hoàn tác', run: () => { box.lastElementChild.textContent = 'Đã bấm Hoàn tác'; } } };
    box.firstElementChild.addEventListener('click', () => CongNoThongBao.show(cau, hoanTac ? undo : {}));
    return box;
  },
  // Cả trang chỉ có một thông báo, nên ở trang Docs mỗi story cần một khung riêng.
  parameters: { docs: { story: { inline: false, height: '220px' }, description: { component: '`CongNoThongBao.show` thật (`cong-no-thong-bao.js`). Mỗi lúc một thông báo, góc dưới bên trái.' } } },
};
const show = async canvasElement => {
  await userEvent.click(within(canvasElement).getByRole('button', { name: 'Hiện thông báo' }));
  return document.querySelector('.cn-toast');
};
export const Success = { name: 'Xong, tự tắt', play: async ({ canvasElement }) => { await expect(await show(canvasElement)).toHaveClass('is-ok'); } };
export const Warning = { name: 'Cần xem', args: { cau: 'Đã ghi phiếu, ảnh chưa tải lên.' }, play: async ({ canvasElement }) => { await expect(await show(canvasElement)).toHaveClass('is-warn'); } };
export const Failure = { name: 'Lỗi', args: { cau: 'Không lưu được. Kiểm tra mạng rồi thử lại.' }, play: async ({ canvasElement }) => { await expect(await show(canvasElement)).toHaveClass('is-error'); } };
export const Undo = { name: 'Có Hoàn tác', args: { cau: 'Đã dời cột Lưu bãi sang phải.', hoanTac: true }, play: async ({ canvasElement }) => {
  await show(canvasElement);
  await userEvent.click(within(document.body).getByRole('button', { name: 'Hoàn tác' }));
  await expect(canvasElement).toHaveTextContent('Đã bấm Hoàn tác');
} };
