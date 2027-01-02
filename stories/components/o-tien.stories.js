import { expect, userEvent, within } from 'storybook/test';
import { el } from '../adapters/dung-html.js';

export default {
  title: '03 Form Controls/Ô nhập tiền',
  id: 'o-tien',
  argTypes: { chu: { name: 'Chữ trong ô' }, tat: { name: 'Tắt' } },
  args: { chu: '', tat: false },
  render: ({ chu, tat }) => {
    const field = el(`<div class="sb-the"><div class="cn-field"><label for="sb-tien">Số tiền</label><input id="sb-tien" class="cn-input cn-money" inputmode="numeric"
      aria-describedby="sb-tien-doc sb-tien-loi" value="${CongNoFormat.esc(chu)}" ${tat ? 'disabled' : ''}><span id="sb-tien-doc" role="status"></span><span class="cn-error" id="sb-tien-loi"></span></div></div>`);
    const input = field.querySelector('input');
    const read = () => {
      const value = CongNoFormat.readVnd(input.value);
      const bad = Boolean(input.value.trim()) && value === null;
      field.querySelector('[role=status]').textContent = value === null ? '' : `Sẽ ghi ${CongNoFormat.money(value, { unit: true })}`;
      field.querySelector('.cn-error').textContent = bad ? 'Chưa đọc được số tiền. Ví dụ 45.000.000.' : '';
      input.setAttribute('aria-invalid', String(bad));
    };
    input.addEventListener('input', read);
    read();
    return field;
  },
  parameters: { docs: { description: { component: 'Hình là `cn-input cn-money`; cách đọc chữ gõ vào là `CongNoFormat.readVnd` thật. Câu "Sẽ ghi" và câu lỗi do story ghép vì mỗi màn đang có câu riêng.' } } },
};
export const Default = { name: 'Gõ thử', play: async ({ canvasElement }) => {
  const canvas = within(canvasElement), input = canvas.getByLabelText('Số tiền');
  await userEvent.type(input, '45.000.000');
  await expect(canvas.getByRole('status')).toHaveTextContent('Sẽ ghi 45.000.000 đ');
  await userEvent.clear(input);
  await userEvent.type(input, '45tr');
  await expect(canvasElement).toHaveTextContent('Chưa đọc được số tiền');
  await userEvent.clear(input);
} };
export const Filled = { name: 'Đã có số', args: { chu: '45.000.000' } };
export const ErrorState = { name: 'Không đọc được', args: { chu: '1,5 triệu' } };
export const Disabled = { name: 'Tắt', args: { chu: '45.000.000', tat: true } };
