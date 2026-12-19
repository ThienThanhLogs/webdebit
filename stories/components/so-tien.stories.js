import { expect } from 'storybook/test';
import { el } from '../adapters/dung-html.js';

export default {
  title: '04 Data Display/Số tiền',
  id: 'so-tien',
  argTypes: {
    soTien: { name: 'Số tiền (đồng)', description: 'Chuỗi chữ số như API trả; số âm có dấu - đứng đầu' },
    chuaCoSo: { name: 'Chưa có số', description: 'NULL, khác 0' }, tamTinh: { name: 'Chưa tính vào tổng' },
    donVi: { name: 'Kèm "đ"', description: 'Đứng một mình thì kèm, trong bảng thì không' },
    dauCong: { name: 'Dấu + cho khoản cộng' }, noi: { name: 'Cột kết quả', description: 'Lớp .is-key' },
  },
  args: { soTien: '48500000', chuaCoSo: false, tamTinh: false, donVi: true, dauCong: false, noi: false },
  render: ({ soTien, chuaCoSo, tamTinh, donVi, dauCong, noi }) => {
    const value = chuaCoSo ? null : String(soTien).trim();
    if (value !== null && !/^-?\d+$/.test(value)) return el('<span class="cn-error">Cần số nguyên, ví dụ 48500000 hoặc -1250000.</span>');
    const cell = CongNoFormat.moneyHtml(value, { unit: donVi, sign: dauCong, pending: tamTinh, tag: 'td', cls: noi ? 'is-key' : '' });
    return el(`<table class="cn-table" style="width:auto" aria-label="Số tiền"><tbody><tr>${cell}</tr></tbody></table>`);
  },
  parameters: { docs: { description: { component: 'Chữ và lớp do `CongNoFormat.moneyHtml` trả về (`cong-no-format.js`), tính bằng BigInt. Web chỉ có tiền VND nên không có tham số loại tiền.' } } },
};
export const Default = { name: 'Có số' };
export const Negative = { name: 'Số âm', args: { soTien: '-1250000' } };
export const Zero = { name: 'Bằng 0', args: { soTien: '0' } };
export const Missing = { name: 'Chưa có số', args: { chuaCoSo: true }, play: async ({ canvasElement }) => {
  await expect(canvasElement).toHaveTextContent('chưa có số');
  await expect(canvasElement).not.toHaveTextContent('0');
} };
export const Provisional = { name: 'Chưa tính', args: { soTien: '315000', tamTinh: true } };
export const Signed = { name: 'Khoản cộng thêm', args: { soTien: '600000', dauCong: true } };
export const Emphasis = { name: 'Cột kết quả', args: { noi: true, donVi: false } };
export const Large = { name: 'Số rất lớn', args: { soTien: '999999999999' }, play: async ({ canvasElement }) => { await expect(canvasElement).toHaveTextContent('999.999.999.999 đ'); } };
