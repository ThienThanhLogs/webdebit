/* Bản thử Sổ khách (livrables/phase-04c-so-khach/28-color-playground.html): phần gõ số và ghi tiền, chạy cùng bộ test trình duyệt trên GitHub.
   Chỉ lấy những phép kiểm không phụ thuộc phông chữ của máy. Bố cục, số dòng, màu vẫn chạy tay: `npm run check:ui:so-khach`.
   Đỏ ở "như web" thì hoặc bản thử chép sai luật đọc số, hoặc web vừa đổi luật: sửa hàm `money` của bản thử cho khớp web, không sửa đáp án.
   Bản mới lên web và bản thử hết việc thì bỏ file này cùng với bản thử. */
const { test, launchShared } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const K = require('../../scripts/kiem-ui/ket-qua.js');
const { chayViec } = require('../../scripts/kiem-ui.js');
const soKhach = require('../../scripts/kiem-ui/so-khach.js');

const URL_BAN_THU = pathToFileURL(path.resolve(__dirname, '../..', soKhach.file)).href;
const PHONG = ['hop-dung-yen', 'no-truoc-sau'];   // đo vị trí trên màn nên phụ thuộc phông của máy

/** Chạy một việc của cổng ở 1265×560, chỉ các mã đã chọn; trả các dòng hỏng. Mã nào không chạy cũng là hỏng. */
async function hong(viec, ma) {
  const browser = await launchShared(), so = K.moSo();
  try { await chayViec(browser, soKhach, URL_BAN_THU, soKhach.VIEC.find(v => v.ten === viec), [1265, 560], so.ghi, { chi: ma }); } finally { await browser.close(); }
  return [...ma.filter(m => !so.dong.some(d => d.ma === m)).map(m => `${m}: không chạy`), ...so.dong.filter(d => !d.dat).map(d => `${d.ma}: ${d.ct}`)];
}

test('Bản thử Sổ khách: ô tiền nào cũng đọc số đúng như web', async () => { assert.deepEqual(await hong('như web', ['doc-tien-nhu-web']), []); });
test('Bản thử Sổ khách: ngày, số container, hãng tàu, shipper nhận và từ chối đúng như web', async () => { assert.deepEqual(await hong('như web', ['doc-chu-nhu-web']), []); });
test('Bản thử Sổ khách: phiếu thu, giá, phụ phí, VAT, đổi tháng và hủy phiếu hỏi đúng lúc, ghi đúng số', async () => {
  const ma = ['xac-nhan-truoc', 'bao-toan', 'sua-lai', 'khong-ghi-doi', 'hoi-trung', 'trung-dung-luat', 'hoi-don-vi', 'chan-nhap-sai', 'giu-nhap', 'hoi-gia', 'doi-thang', 'vat-tung-thang', 'phi-sai-bao', 'huy-ly-do', 'huy-dung-phieu'];
  assert.ok(ma.every(m => soKhach.PHEP_KIEM[m] && !PHONG.includes(m)));
  assert.deepEqual(await hong('phiếu thu', ma), []);
});
