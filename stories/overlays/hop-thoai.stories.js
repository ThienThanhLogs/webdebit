import { expect, userEvent, waitFor, within } from 'storybook/test';
import { el } from '../adapters/dung-html.js';

const FORM = '<div class="cn-field"><label for="sb-so-tien">Số tiền</label><input id="sb-so-tien" name="so_tien" class="cn-input cn-money" inputmode="numeric"></div>'
  + '<div class="cn-field"><label for="sb-ghi-chu">Ghi chú</label><input id="sb-ghi-chu" name="ghi_chu" class="cn-input"></div>';
const PAIRS = '<div class="cn-pair"><span>Nợ trước khi xóa</span><b class="cn-money">48.500.000 đ</b></div><div class="cn-pair"><span>Nợ sau khi xóa</span><b class="cn-money">36.000.000 đ</b></div>';
const LOAI = {
  'Xem': { kind: 'xem', body: PAIRS },
  'Nhập': { kind: 'nhap', body: FORM, draftKey: 'storybook:phieu-thu', actions: [{ label: 'Ghi phiếu', primary: true, run: box => box.error('Đây là Storybook nên không ghi gì.') }] },
  'Hỏi': { kind: 'hoi', body: PAIRS, actions: [{ label: 'Xóa dòng', danger: true, run: box => box.done() }] },
};

export default {
  title: '07 Overlays/Hộp thoại',
  id: 'hop-thoai',
  argTypes: { loai: { name: 'Loại', control: 'inline-radio', options: Object.keys(LOAI) }, tieuDe: { name: 'Tiêu đề' }, rong: { name: 'Khổ rộng' } },
  args: { loai: 'Xem', tieuDe: 'Chuyến DEMU1000001', rong: false },
  render: ({ loai, tieuDe, rong }) => {
    const box = el('<div><button type="button" class="cn-btn">Mở hộp</button><p class="sb-ket-qua" role="status"></p></div>');
    box.firstElementChild.addEventListener('click', () => CongNoModal.open({ ...LOAI[loai], title: tieuDe, wide: rong,
      onClose: (reason, how) => { box.lastElementChild.textContent = `Đã đóng: ${reason}, bằng ${how}`; } }));
    return box;
  },
  parameters: { docs: { story: { inline: false, height: '360px' }, description: { component: '`CongNoModal.open` thật (`cong-no-modal.js`). Hộp Nhập giữ nháp khi đóng; hộp Hỏi đặt tiêu điểm ở Thôi.' } } },
};
const open = async canvasElement => {
  await userEvent.click(within(canvasElement).getByRole('button', { name: 'Mở hộp' }));
  return within(document.body).getByRole('dialog');
};
export const View = { name: 'Xem', play: async ({ canvasElement }) => { await expect(await open(canvasElement)).toBeVisible(); } };
export const Form = { name: 'Nhập, giữ nháp', args: { loai: 'Nhập', tieuDe: 'Ghi phiếu thu' }, play: async ({ canvasElement }) => {
  const dialog = await open(canvasElement);
  const input = within(dialog).getByLabelText('Số tiền');
  if (input.value) await userEvent.click(within(dialog).getByRole('button', { name: 'Xóa nháp' }));
  await userEvent.type(input, '12.500.000');
  await userEvent.keyboard('{Escape}');
  const again = await open(canvasElement);
  await expect(within(again).getByLabelText('Số tiền')).toHaveValue('12.500.000');
  await expect(again).toHaveTextContent('Nháp chưa ghi');
} };
export const Confirm = { name: 'Hỏi trước khi xóa', args: { loai: 'Hỏi', tieuDe: 'Xóa chuyến DEMU1000001?' }, play: async ({ canvasElement }) => {
  const dialog = await open(canvasElement);
  await expect(within(dialog).getByRole('button', { name: 'Thôi' })).toHaveFocus();
} };
export const EscapeReturnsFocus = { name: 'Escape trả tiêu điểm', args: { loai: 'Hỏi', tieuDe: 'Xóa chuyến DEMU1000001?' }, play: async ({ canvasElement }) => {
  await open(canvasElement);
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(document.querySelector('.cn-dialog')).toBeNull());
  await expect(within(canvasElement).getByRole('button', { name: 'Mở hộp' })).toHaveFocus();
  await expect(canvasElement).toHaveTextContent('Đã đóng: thoi, bằng esc');
} };
