import { expect, userEvent, within } from 'storybook/test';
import { el } from '../adapters/dung-html.js';

const esc = value => CongNoFormat.esc(value);
let count = 0;
function o({ nhan, chu, goiY, loi, tat, chiDoc, loai }) {
  const id = `sb-o-${count += 1}`;
  const attrs = `id="${id}" class="cn-input" ${tat ? 'disabled' : ''} ${loi ? `aria-invalid="true" aria-describedby="${id}-loi"` : ''}`;
  const field = loai === 'Nhiều dòng' ? `<textarea ${attrs} ${chiDoc ? 'readonly' : ''} placeholder="${esc(goiY)}">${esc(chu)}</textarea>`
    : loai === 'Chọn' ? `<select ${attrs}><option>${esc(chu || 'Thu tiền')}</option><option>Cấn trừ</option></select>`
      : `<input ${attrs} ${chiDoc ? 'readonly' : ''} value="${esc(chu)}" placeholder="${esc(goiY)}">`;
  return el(`<div class="sb-the"><div class="cn-field"><label for="${id}">${esc(nhan)}</label>${field}<span class="cn-error" id="${id}-loi">${esc(loi)}</span></div></div>`);
}
export default {
  title: '03 Form Controls/Ô chữ',
  id: 'o-chu',
  render: o,
  argTypes: { nhan: { name: 'Nhãn' }, chu: { name: 'Chữ trong ô' }, goiY: { name: 'Gợi ý' }, loi: { name: 'Câu lỗi' }, tat: { name: 'Tắt' }, chiDoc: { name: 'Chỉ đọc' },
    loai: { name: 'Loại', control: 'inline-radio', options: ['Một dòng', 'Nhiều dòng', 'Chọn'] } },
  args: { nhan: 'Ghi chú', chu: '', goiY: 'Chuyển khoản ngân hàng', loi: '', tat: false, chiDoc: false, loai: 'Một dòng' },
  parameters: { docs: { description: { component: 'Lớp `cn-field`, `cn-input`, `cn-error`. Nhãn đứng trên ô, lỗi ngay dưới ô.' } } },
};
export const Default = { name: 'Trống', play: async ({ canvasElement }) => {
  const input = within(canvasElement).getByLabelText('Ghi chú');
  await userEvent.type(input, 'Chuyển khoản 3/12');
  await expect(input).toHaveValue('Chuyển khoản 3/12');
  await userEvent.clear(input);
} };
export const ErrorState = { name: 'Lỗi', args: { nhan: 'Ngày thu', chu: '31/02/2026', loi: 'Ngày này không có thật.' } };
export const Disabled = { name: 'Tắt', args: { chu: 'Đang gửi', tat: true } };
export const ReadOnly = { name: 'Chỉ đọc', args: { chu: 'Chép từ Sheet', chiDoc: true } };
export const Textarea = { name: 'Nhiều dòng', args: { loai: 'Nhiều dòng', chu: 'Khách trả gộp hai lần chuyển.\nLần hai thiếu phí ngân hàng.' } };
export const Select = { name: 'Chọn', args: { loai: 'Chọn', nhan: 'Hình thức', chu: 'Thu tiền' } };
export const LongContent = { name: 'Chữ dài', args: { chu: 'Khách trả gộp hai lần chuyển cho tháng 10 và tháng 11, lần hai thiếu phí ngân hàng' } };
