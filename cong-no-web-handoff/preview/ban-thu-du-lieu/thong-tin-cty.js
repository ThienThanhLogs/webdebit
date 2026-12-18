// Dữ liệu giả cho bản bấm thử trang Thông tin cty (THONG-TIN-CTY-01). Nạp sau ban-thu-shim.js, trước script của trang.
// Tên khách, công ty, mã số thuế, số tài khoản đều bịa; số tài khoản chỉ là dãy số vô nghĩa.
(() => {
'use strict';
const customer = (n, rows) => ({
  name: `Mẫu Thử ${n}`, company: n % 2 ? `Công ty TNHH Mẫu Thử ${n}` : `Mẫu Thử ${n}`, rows,
  invoice: `Công ty TNHH Mẫu Thử ${n}\nMST: 0100000${n}\nĐịa chỉ: Số ${n} Đường Thử, Quận Giả, Thành phố Mẫu`,
  shipper: n % 3 ? `Kho Mẫu ${n}, Khu công nghiệp Thử, Tỉnh Giả` : '',
  bank: n % 4 ? `Ngân hàng Thử, chi nhánh Giả, STK 000000${n}` : '',
});
const customers = Array.from({ length: 24 }, (_, i) => customer(i + 1, [i * 6 + 3, i * 6 + 8]));
const accounts = [1, 2, 3].map(n => ({
  label: `USD · Ngân hàng Thử ${n}`, bank: `Ngân hàng Thử ${n}`, beneficiary: `CÔNG TY TNHH MẪU NHẬN TIỀN ${n}`, account: `000000000${n}`,
  lines: [{ label: 'ACC NAME', value: `CÔNG TY TNHH MẪU NHẬN TIỀN ${n}` }, { label: 'ACC NO', value: `000000000${n}` }, { label: 'BANK', value: `Ngân hàng Thử ${n}, chi nhánh Giả` }],
}));
BanThu.on('GET', '/api/v7/company-info', () => ({ available: true, read_at: new Date(Date.now() - 1800000).toISOString(), customers, accounts }));
})();
