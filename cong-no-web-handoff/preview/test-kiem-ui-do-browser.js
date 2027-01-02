/* Hàm đo của cổng kiểm giao diện (scripts/kiem-ui/do.js), thử trên một trang nhỏ tự dựng: mỗi ca có một chỗ đúng và một chỗ sai đặt cạnh nhau.
   Không dùng bản thử Sổ khách: hàm đo phải đúng cho mọi màn, và ca này còn chạy được sau khi bản thử bị bỏ. */
const { test, launchShared } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const D = require('../../scripts/kiem-ui/do.js');

const CSS = `*{box-sizing:border-box}body{margin:0;font:16px/20px sans-serif}
#man{position:relative;width:600px;height:400px;overflow:hidden;background:#fff}
.cuon{height:300px;overflow:auto;position:relative}table{border-collapse:collapse;width:100%}td,th{height:30px;padding:0 8px}
thead th{position:sticky;top:0;background:#123;color:#fff;z-index:2}tfoot td{position:sticky;bottom:0;background:#def;z-index:2}`;
const BANG = (n = 30) => `<div class="cuon"><table><thead><tr><th data-c="so">Số</th></tr></thead><tbody>${Array.from({ length: n }, (_, i) => `<tr class="d"><td class="m">Dòng ${i + 1}</td></tr>`).join('')}</tbody><tfoot><tr><td>Tổng</td></tr></tfoot></table></div>`;
const CH = { goc: '#man', hop: '.hop', khoi: { Bảng: '.cuon', Đầu: '.dau' }, motDong: ['.nhan'], dauCot: { o: 'th[data-c]', ten: 'data-c' } };

async function tren(body, viec) {
  const browser = await launchShared();
  try {
    const page = await browser.newPage({ viewport: { width: 600, height: 400 } });
    await page.setContent(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><style>${CSS}</style></head><body><div id="man">${body}</div></body></html>`);
    return await viec(page);
  } finally {
    await browser.close();
  }
}
const doMan = body => tren(body, page => page.evaluate(D.doMan, CH));

test('Đếm dòng: chỉ tính dòng lộ trọn, dòng nằm dưới đầu bảng hay dòng tổng ghim thì không', async () => {
  await tren(BANG(), async page => {
    const dem = () => page.evaluate(D.demDong, { goc: '#man', dong: 'tr.d' }), cuon = y => page.evaluate(v => { document.querySelector('.cuon').scrollTop = v; }, y);
    assert.equal(await dem(), 8);                       // 300 − 30 (đầu) − 30 (tổng) = 240px, vừa 8 dòng 30px
    await cuon(15); assert.equal(await dem(), 7);       // lệch nửa dòng: dòng đầu và dòng cuối đều bị cắt
    await page.addStyleTag({ content: 'thead th{height:90px}' }); await cuon(0);
    assert.equal(await dem(), 6);                       // ghim cao thêm 60px thì mất đúng hai dòng
    // 100px dưới vùng cuộn, 90px đầu bảng, 30px dòng tổng: 220 trên 400px không dành cho dòng dữ liệu.
    assert.ok(Math.abs(await page.evaluate(D.phanGhim, { goc: '#man', dong: 'tr.d', oMau: 'td.m' }) - 55) <= 1);
  });
  assert.equal(await tren('<p>trống</p>', page => page.evaluate(D.phanGhim, { goc: '#man', dong: 'tr.d', oMau: 'td.m' })), null);
});

test('Số tiền: bắt số bị cắt, bị che, bị gãy dòng; số cuộn tới được hoặc nằm sau lớp trong suốt thì không', async () => {
  const kq = await doMan(`<div class="dung">1.250.000</div>
    <div style="width:40px;overflow:hidden;white-space:nowrap">2.250.000</div>
    <div style="position:relative;width:200px">3.250.000<i style="position:absolute;inset:0;background:#fff"></i></div>
    <div style="width:40px;overflow-wrap:anywhere">4.250.000.000</div>
    <div style="position:relative;width:200px">5.250.000<i style="position:absolute;inset:0"></i></div>
    <div class="cuon" style="height:40px"><p>6.250.000</p><p style="margin-top:200px">7.250.000</p></div>
    <input value="8.250.000.000.000" style="width:60px"><input value="9.250.000" style="width:200px">`);
  assert.deepEqual(kq.tien.map(t => t.split(':')[0]), ['chỉ thấy một phần', 'bị che hoặc nằm ngoài màn', 'gãy dòng', 'ô nhập không thấy hết số']);
  for (const so of ['2.250.000', '3.250.000', '4.250.000.000']) assert.ok(kq.tien.some(t => t.includes(so)), so);
});

test('Chữ bị khối khác đè thì bắt; chữ chủ động rút gọn bằng dấu ba chấm hoặc đang ẩn thì không', async () => {
  const kq = await doMan(`<p>Tên khách <b style="position:absolute;left:0;top:0;width:300px;height:60px;background:#fff"></b></p>
    <p style="margin-top:60px;width:60px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Ghi chú rất dài bị rút gọn</p>
    <p style="visibility:hidden">Đang ẩn</p><p>Đọc được</p>`);
  assert.deepEqual(kq.che, ['"Tên khách" ở p']);
});

test('Hộp đang mở: bắt chữ lọt ra ngoài và chữ sát viền khung; phần nền bị hộp phủ thì bỏ qua', async () => {
  const kq = await doMan(`<p>Nền bị phủ 1.111.000</p>
    <div class="hop" style="position:absolute;inset:0 100px 40px 0;background:#fff">
      <p style="position:absolute;left:560px;top:20px;white-space:nowrap">Ghi chú văng ra</p>
      <div style="border:1px solid #999;padding:0 1px;width:200px;text-align:right">Sát viền</div>
      <div style="border:1px solid #999;padding:0 12px;width:200px">Có chừa lề</div></div>`);
  assert.equal(kq.hop, true);
  assert.deepEqual(kq.ngoaiHop, ['"Ghi chú văng ra" ở p']);
  assert.deepEqual(kq.sat, ['"Sát viền" ở div chạm viền div']);
  assert.deepEqual(kq.tien, []);
  const to = await doMan('<div class="hop" style="position:absolute;left:0;top:0;width:300px;height:500px"></div>');
  assert.deepEqual(to.ngoaiHop, ['cả hộp div.hop vượt ra ngoài màn']);
});

test('Nhãn rớt dòng, vùng cuộn lồng nhau, kích thước và chữ từng khối', async () => {
  const kq = await doMan(`<p class="dau">Đầu trang</p><button class="nhan" style="width:60px">Ghi phiếu thu</button><button class="nhan">Hủy</button>
    <div class="cuon" style="height:120px"><div style="height:60px;overflow-y:auto"><p style="height:200px">trong</p></div><p style="height:200px">ngoài</p></div>`);
  assert.deepEqual(kq.gay, ['"Ghi phiếu thu" ở button.nhan']);
  assert.deepEqual(kq.cuon.map(c => c.long), [false, true]);
  assert.deepEqual([kq.khoi['Bảng'].h, kq.khoi['Bảng'].chu], [120, ['trong', 'ngoài']]);
  assert.deepEqual((await doMan(BANG(3))).cot, { so: [0, 600] });
  assert.equal(kq.khoi['Bảng'].chu.includes('Đầu trang'), false);
});

test('Vùng bấm: tính cả phần nới bằng ::after và nhãn bọc ngoài, bỏ qua nút mới ló một phần ở mép vùng cuộn', async () => {
  const kq = await tren(`<style>button{height:20px;width:60px;padding:0;border:0}.noi{position:relative}.noi::after{content:"";position:absolute;inset:-10px}</style>
    <div style="padding:20px"><button>Thấp</button></div><div style="padding:20px"><button class="noi">Nới</button></div>
    <label style="display:block;width:200px;height:40px"><input type="checkbox">Không rõ ngày</label>
    <div style="height:30px;overflow-y:auto"><button style="display:block;margin-top:20px">Ló</button></div>`, page => page.evaluate(D.vungBam, { goc: '#man', hop: '.hop', dong: 'tr.d' }));
  assert.deepEqual(kq.map(b => [b.ten, b.h]), [['Thấp', 20], ['Nới', 40], ['INPUT', 40]]);
});

test('Bàn phím: danh sách ô nhận Tab bỏ nút đang ẩn, vị trí tiêu điểm khớp danh sách, thấy được viền', async () => {
  await tren(`<style>button:focus{outline:2px solid #06c}</style><div class="hop"><button id="a">Một</button><button style="visibility:hidden">Ẩn</button><button disabled>Khóa</button><input data-p="tien"></div>`, async page => {
    const ds = await page.evaluate(D.nhanTab, { goc: '#man', hop: '.hop' });
    assert.deepEqual(ds.map(x => x.ten), ['Một', 'tien']);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(D.viTri), ds[0].i);
    const t = await page.evaluate(D.tieuDiem, { goc: '#man', khoi: CH.khoi, hop: '.hop' });
    assert.deepEqual([t.noi, t.ten, t.vien], ['hộp', 'Một', true]);
    await page.keyboard.press('Tab'); assert.equal(await page.evaluate(D.viTri), ds[1].i);
  });
});

test('So ảnh: giống hệt là 0%, đổi nửa trên khoảng 50%, khác cỡ thì không so', async () => {
  await tren('<div class="o" style="height:200px;background:#123"></div>', async page => {
    const chup = async o => (await page.screenshot(o)).toString('base64'), a = await chup();
    assert.equal(await page.evaluate(D.khacAnh, [a, a]), 0);
    await page.addStyleTag({ content: '.o{background:#fff!important}' });
    assert.equal(await page.evaluate(D.khacAnh, [a, await chup()]), 50);
    assert.equal(await page.evaluate(D.khacAnh, [a, await chup({ clip: { x: 0, y: 0, width: 100, height: 100 } })]), null);
  });
});
