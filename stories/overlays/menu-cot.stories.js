import { expect, userEvent, waitFor, within } from 'storybook/test';
import { el } from '../adapters/dung-html.js';

// Nội dung menu do SoKhachV7ColMenu.column thật trả về, khung menu là CongNoMenu.open thật. Story chỉ dựng nút tiêu đề cột và câu kết quả.
const VI_TRI = { 'Cột đầu': 0, 'Cột giữa': 1, 'Cột cuối': 2 };
function cot({ ten, viTri, rieng, cuocTau, quanLy }) {
  const box = el(`<div><button type="button" class="cn-btn" aria-haspopup="menu" aria-expanded="false">${CongNoFormat.esc(ten)}</button><p class="sb-ket-qua" role="status"></p></div>`);
  const button = box.firstElementChild;
  button.addEventListener('click', () => {
    if (CongNoMenu.isOpen(button)) { CongNoMenu.close(); return; }
    const groups = SoKhachV7ColMenu.column({ book: rieng, at: VI_TRI[viTri], count: 3, admin: quanLy, ocean: cuocTau });
    CongNoMenu.open({ name: `Cột ${ten}`, opener: () => (button.isConnected ? button : null),
      groups: groups.map(group => ({ ...group, items: group.items.map(({ href: _href, ...item }) => ({ ...item, run: () => { box.lastElementChild.textContent = `Đã chọn: ${item.label}`; } })) })) });
  });
  return box;
}

export default {
  title: '07 Overlays/Menu cột',
  id: 'menu-cot',
  render: cot,
  argTypes: {
    ten: { name: 'Tên cột' }, viTri: { name: 'Vị trí', control: 'inline-radio', options: Object.keys(VI_TRI) },
    rieng: { name: 'Cột riêng của khách', description: 'Tắt: cột dùng chung cho mọi sổ' }, cuocTau: { name: 'Là cột Cước tàu', description: 'Không dời được' },
    quanLy: { name: 'Người quản lý', description: 'Người thường không có lối sang trang Loại phụ phí' },
  },
  args: { ten: 'Lưu bãi', viTri: 'Cột giữa', rieng: false, cuocTau: false, quanLy: true },
  parameters: { docs: { story: { inline: false, height: '330px' }, description: { component: 'Nội dung từ `so-khach-v7-cot-phi-menu.js`, hành vi từ `cong-no-menu.js`. Cột trống hay có dữ liệu thì menu như nhau, khác ở hộp hỏi khi bấm Ẩn cột (xem 08 Data Grid, Bảng chuyến).' } } },
};

const open = async canvasElement => {
  await userEvent.click(within(canvasElement).getByRole('button'));
  return within(document.body).getByRole('menu');
};
const item = (menu, name) => within(menu).getByRole('menuitem', { name });
const off = node => node.getAttribute('aria-disabled') === 'true';

export const Middle = { name: 'Cột giữa', play: async ({ canvasElement }) => {
  const menu = await open(canvasElement);
  await expect([off(item(menu, 'Dời sang trái')), off(item(menu, 'Dời sang phải'))]).toEqual([false, false]);
} };
export const First = { name: 'Cột đầu', args: { viTri: 'Cột đầu' }, play: async ({ canvasElement }) => { await expect(off(item(await open(canvasElement), 'Dời sang trái'))).toBe(true); } };
export const Last = { name: 'Cột cuối', args: { viTri: 'Cột cuối' }, play: async ({ canvasElement }) => { await expect(off(item(await open(canvasElement), 'Dời sang phải'))).toBe(true); } };
export const CustomerColumn = { name: 'Cột riêng của khách', args: { rieng: true }, play: async ({ canvasElement }) => {
  const menu = await open(canvasElement);
  await expect(item(menu, 'Bỏ cột…')).toBeVisible();
  await expect(item(menu, 'Dùng cho mọi sổ')).toBeVisible();
} };
export const OceanColumn = { name: 'Cột Cước tàu', args: { ten: 'Cước tàu', rieng: true, cuocTau: true }, play: async ({ canvasElement }) => { await expect(within(await open(canvasElement)).queryByText('Dời sang trái')).toBeNull(); } };
export const PlainUser = { name: 'Người dùng thường', args: { quanLy: false }, play: async ({ canvasElement }) => { await expect(within(await open(canvasElement)).queryByText('Quản lý loại phụ phí')).toBeNull(); } };

export const KeyboardNavigation = { name: 'Đi bằng phím', play: async ({ canvasElement }) => {
  const menu = await open(canvasElement);
  const items = within(menu).getAllByRole('menuitem');
  await expect(items[0]).toHaveFocus();
  await userEvent.keyboard('{ArrowDown}');
  await expect(items[1]).toHaveFocus();
  await userEvent.keyboard('{End}');
  await expect(items.at(-1)).toHaveFocus();
  await userEvent.keyboard('{ArrowDown}');
  await expect(items[0]).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  await expect(canvasElement).toHaveTextContent('Đã chọn: Dời sang trái');
} };
export const EscapeCloses = { name: 'Đóng bằng Escape', play: async ({ canvasElement }) => {
  await open(canvasElement);
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(document.querySelector('.cn-menu')).toBeNull());
  await expect(within(canvasElement).getByRole('button')).toHaveFocus();
} };
export const ClickOutside = { name: 'Đóng khi bấm ra ngoài', play: async ({ canvasElement }) => {
  await open(canvasElement);
  await userEvent.click(canvasElement.ownerDocument.body);
  await waitFor(() => expect(document.querySelector('.cn-menu')).toBeNull());
} };
