import { expect, userEvent, within } from 'storybook/test';
import { el } from '../adapters/dung-html.js';

const { esc, moneyHtml, sum } = CongNoFormat;
const TAG = [['is-critical', 'Quá hạn'], null, ['is-warning', 'Chưa giá'], ['is-credit', 'Trả thừa']];
const LEFT = ['48500000', '0', null, '-2500000', '89150000', '12400000'];
const THANG = 12;

function bang({ soDong, tenDai, nhieuCot, danhSach, dongCong }) {
  const months = nhieuCot ? THANG : 2;
  const rows = Array.from({ length: soDong }, (_, index) => ({
    name: `Khách mẫu ${index + 1}${tenDai && index === 0 ? ', công ty xuất nhập khẩu nông sản có tên rất dài để thử chỗ xuống dòng' : ''}`,
    values: Array.from({ length: months }, (__, month) => (LEFT[index % 6] === null && month === 0 ? null : String(((index * 7 + month * 3) % 9) * 1250000))),
    left: LEFT[index % 6], tag: TAG[index % 4] }));
  const total = values => sum(values.filter(value => value !== null)).toString();
  const wrap = el(`<div class="cn-table-wrap"><table class="cn-table${danhSach ? ' is-stack' : ''}">
    <thead><tr><th scope="col" class="cn-pin">Khách</th>${Array.from({ length: months }, (_, month) => `<th scope="col" class="cn-money">T${month + 1} (đ)</th>`).join('')}<th scope="col" class="cn-money is-key">Còn nợ (đ)</th><th scope="col">Trạng thái</th></tr></thead>
    <tbody>${rows.map(row => `<tr><th scope="row" class="cn-pin">${esc(row.name)}</th>${row.values.map(value => moneyHtml(value, { tag: 'td' })).join('')}${moneyHtml(row.left, { tag: 'td', cls: 'is-key' })}<td>${row.tag ? `<span class="cn-tag ${row.tag[0]}">${row.tag[1]}</span>` : ''}</td></tr>`).join('')}</tbody>
    ${dongCong ? `<tfoot><tr><th scope="row" class="cn-pin">Cộng</th>${Array.from({ length: months }, (_, month) => moneyHtml(total(rows.map(row => row.values[month])), { tag: 'td' })).join('')}${moneyHtml(total(rows.map(row => row.left)), { tag: 'td', cls: 'is-key' })}<td></td></tr></tfoot>` : ''}</table></div>`);
  // CongNoThanhPhan.table đo bề rộng nên phải chạy khi bảng đã nằm trong trang.
  requestAnimationFrame(() => CongNoThanhPhan.table(wrap, { label: 'Còn nợ theo khách' }));
  return wrap;
}
export default {
  title: '08 Data Grid/Bảng chung',
  id: 'bang',
  render: bang,
  argTypes: { soDong: { name: 'Số dòng', control: { type: 'range', min: 0, max: 40 } }, tenDai: { name: 'Tên khách dài' }, nhieuCot: { name: '12 tháng, cuộn ngang' },
    danhSach: { name: 'Màn hẹp thành danh sách', description: 'Lớp .is-stack, thấy khi khung tới 760px' }, dongCong: { name: 'Dòng cộng' } },
  args: { soDong: 6, tenDai: false, nhieuCot: false, danhSach: false, dongCong: true },
  parameters: { docs: { description: { component: 'Lớp `cn-table` và `CongNoThanhPhan.table`: cột khách ghim trái, đầu cột ghim, dòng cộng. Dữ liệu giả do story tạo.' } } },
};
export const Default = { name: 'Vừa khung' };
export const Wide = { name: 'Cuộn ngang, cột khách ghim', args: { nhieuCot: true } };
export const LongName = { name: 'Tên khách dài', args: { tenDai: true } };
export const Stacked = { name: 'Danh sách trên điện thoại', args: { danhSach: true }, globals: { viewport: { value: 'm390', isRotated: false } } };
export const Empty = { name: 'Không có dòng', args: { soDong: 0, dongCong: false } };

const O = { 'Chữ': () => '<td>Nơi A</td>', 'Tiền': () => moneyHtml('48500000', { tag: 'td' }), 'Số âm': () => moneyHtml('-1250000', { tag: 'td' }), 'Bằng 0': () => moneyHtml('0', { tag: 'td' }),
  'Chưa có số': () => moneyHtml(null, { tag: 'td' }), 'Chưa tính': () => moneyHtml('315000', { tag: 'td', pending: true }), 'Cột kết quả': () => moneyHtml('48500000', { tag: 'td', cls: 'is-key' }), 'Nhãn': () => '<td><span class="cn-tag is-warning">Chưa giá</span></td>' };
export const Cells = { name: 'Mọi loại ô', parameters: { controls: { disable: true } }, render: () => el(`<table class="cn-table" style="width:auto"><thead><tr><th>Loại ô</th><th>Ô</th></tr></thead><tbody>${Object.entries(O)
  .map(([name, cell]) => `<tr><th scope="row">${name}</th>${cell()}</tr>`).join('')}</tbody></table>`) };
export const KeyboardScroll = { name: 'Cuộn ngang bằng phím', args: { nhieuCot: true }, decorators: [story => { const box = el('<div style="max-width:700px"></div>'); box.append(story()); return box; }],
  play: async ({ canvasElement }) => {
    const region = await within(canvasElement).findByRole('region', { name: 'Còn nợ theo khách' });
    region.focus();
    await expect(region).toHaveFocus();
    await userEvent.tab();
  } };
