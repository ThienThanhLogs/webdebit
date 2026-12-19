// Dữ liệu giả cho bản bấm thử trang Thông tin cty (THONG-TIN-CTY-01). Nạp sau ban-thu-shim.js, trước script của trang.
// Tên khách, công ty, mã số thuế, số tài khoản đều bịa; số tài khoản chỉ là dãy số vô nghĩa.
// Hình dạng theo số đếm trên web thật 19/12/2026 (chỉ đếm, không chép): 121 khách, tên giữa 35 và dài nhất 80 chữ, hóa đơn 4–8 dòng,
// ngân hàng giữa 6 và nhiều nhất 20 dòng, 32 tài khoản. Bản cũ có tên 10 chữ, mỗi ô một dòng nên che mất lỗi tên rớt 6 dòng.
(() => {
'use strict';
const NAMES = ['MAU THU CO.,LTD', 'GIA LAP TRADING COMPANY LIMITED', 'MAU THU FRUIT IMPORT EXPORT COMPANY LIMITED',
  'VI DU AGRICULTURAL PRODUCTS PROCESSING AND TRADING COMPANY LIMITED', 'KHONG CO THAT FRESH FRUIT IMPORT EXPORT AND LOGISTICS SERVICES JOINT STOCK COMPANY'];
const LEGAL = ['CÔNG TY TNHH MẪU THỬ', 'CÔNG TY TNHH THƯƠNG MẠI GIẢ LẬP', 'CÔNG TY TNHH XUẤT NHẬP KHẨU TRÁI CÂY MẪU THỬ',
  'CÔNG TY TNHH CHẾ BIẾN VÀ THƯƠNG MẠI NÔNG SẢN VÍ DỤ', 'CÔNG TY CỔ PHẦN DỊCH VỤ XUẤT NHẬP KHẨU TRÁI CÂY KHÔNG CÓ THẬT'];
const id = n => String(n).padStart(3, '0');
const bankLines = n => [`MAU THU BENEFICIARY ${n}`, `STK: 0000000${id(n)}`, 'NGAN HANG THU - CHI NHANH GIA', 'ADD: 1 DUONG THU, QUAN GIA, THANH PHO MAU', 'SWIFT: TESTVNVX', 'TEL: 0000 000 000'];
const customer = n => {
  const kind = n % NAMES.length, short = n % 5 === 1;   // một phần khách có tên ngắn ở cột A, tên công ty riêng
  const company = `${NAMES[kind]}${kind < 3 ? ` ${n}` : ''}`;
  // Vài khách ghi nhiều ngân hàng liền nhau (tới 20 dòng), vài khách chưa có ngân hàng.
  const bank = n % 9 === 0 ? '' : Array.from({ length: n % 12 === 1 ? 3 : 1 }, (_, i) => bankLines(n + i * 200)).flat().concat(n % 12 === 1 ? ['GHI CHU: DUNG TAI KHOAN DAU', 'CAP NHAT LAI'] : []);
  return {
    name: short ? `Mẫu ${n}` : company, company, rows: [n * 6 + 3, n * 6 + 8],
    invoice: n % 40 === 0 ? '' : [`${LEGAL[kind]} ${n}`, n % 24 === 5 ? '' : `MST: 0100000${id(n)}`, `Địa chỉ: Số ${n} Đường Thử, Khu phố Giả, Phường Mẫu, Thành phố Ví Dụ, Tỉnh Không Có Thật`, 'Giám đốc: Nguyễn Thử',
      ...(n % 7 === 0 ? ['Điện thoại: 0000 000 000', 'Email: thu@example.com'] : [])].filter(Boolean).join('\n'),
    shipper: n % 20 === 0 ? '' : [company, `ADD: ${n} FAKE STREET, SAMPLE WARD, EXAMPLE CITY, TEST PROVINCE, VIETNAM`, `TAX CODE: 0100000${id(n)}`].join('\n'),
    bank: Array.isArray(bank) ? bank.join('\n') : bank,
    header: { name: company, tax_id: n % 24 === 5 ? null : `0100000${id(n)}` },
  };
};
const customers = Array.from({ length: 121 }, (_, i) => customer(i + 1));
const accounts = Array.from({ length: 32 }, (_, i) => {
  const n = i + 1, beneficiary = `${NAMES[i % NAMES.length]} ${n}`;
  return { label: `${i % 3 ? 'USD' : 'VND'} · NGAN HANG THU ${n}`, bank: `NGAN HANG THU ${n}`, beneficiary, account: `0000000${id(n)}`,
    lines: [{ label: 'ACC NAME', value: beneficiary }, { label: 'ACC NO', value: `0000000${id(n)}` }, { label: 'BANK', value: `NGAN HANG THU ${n}, CHI NHANH GIA` }] };
});
BanThu.on('GET', '/api/v7/company-info', () => ({ available: true, read_at: new Date(Date.now() - 1800000).toISOString(), customers, accounts }));
})();
