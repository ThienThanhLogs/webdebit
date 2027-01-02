import { el } from '../adapters/dung-html.js';

const SAC = { 'Trung tính': '', 'Thông tin': 'is-info', 'Tốt': 'is-ok', 'Cần để ý': 'is-warning', 'Nghiêm trọng': 'is-critical', 'Trả thừa': 'is-credit' };
export default {
  title: '04 Data Display/Nhãn trạng thái',
  id: 'nhan-trang-thai',
  render: ({ chu, sac }) => el(`<span class="cn-tag ${SAC[sac]}">${CongNoFormat.esc(chu)}</span>`),
  argTypes: { chu: { name: 'Chữ' }, sac: { name: 'Nghĩa', control: 'select', options: Object.keys(SAC) } },
  args: { chu: 'Chưa giá', sac: 'Cần để ý' },
  parameters: { docs: { description: { component: 'Lớp `cn-tag`. Không bấm được, luôn có chữ: không bao giờ chỉ có màu.' } } },
};
export const Warning = { name: 'Cần để ý' };
export const Critical = { name: 'Nghiêm trọng', args: { chu: 'Quá hạn', sac: 'Nghiêm trọng' } };
export const Success = { name: 'Tốt', args: { chu: 'Đã ghi', sac: 'Tốt' } };
export const Credit = { name: 'Trả thừa', args: { chu: 'Trả thừa', sac: 'Trả thừa' } };
export const Neutral = { name: 'Trung tính', args: { chu: 'Chờ kiểm', sac: 'Trung tính' } };
export const Info = { name: 'Thông tin', args: { chu: 'Booking đổi', sac: 'Thông tin' } };
export const LongContent = { name: 'Chữ dài', args: { chu: 'Chưa giá, đang chờ bảng giá tháng 12 của khách', sac: 'Cần để ý' } };
