/* Bộ quét bố cục cả web (scripts/quet-bo-cuc.js): hàm đo bắt đúng sáu loại lỗi trên trang tự dựng, rồi quét mọi trang có dữ liệu
   giả ở ba cỡ màn và so với mức trần (scripts/quet-bo-cuc-baseline.json). Lỗi mới thì đỏ, hết lỗi mà mức trần còn ghi cũng đỏ:
   chạy `node scripts/quet-bo-cuc.js --update` để hạ mức. Chỉ chạy riêng file này: `node --test <file này>`. */
const { test, launchShared } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { doTrang } = require('../../scripts/quet-bo-cuc-do.js');
const quet = require('../../scripts/quet-bo-cuc.js');

async function measure(body, width = 390) {
  const browser = await launchShared();
  try {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    await page.setContent(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><style>body{margin:0;font:14px sans-serif}</style></head><body>${body}</body></html>`);
    const { muc } = await page.evaluate(doTrang);
    return muc;
  } finally {
    await browser.close();
  }
}
const of = (muc, loai) => muc.filter(m => m.loai === loai);

test('trang sạch: không có phát hiện nào', async () => {
  const muc = await measure(`<div style="width:300px;margin:8px"><button>Ghi</button><table style="width:100%"><tr><td>a</td><td>b</td></tr></table></div>`);
  assert.deepEqual(muc, []);
});

test('1. trang cuộn ngang: đo đúng số px thò ra', async () => {
  const muc = await measure('<div style="width:600px;height:20px">rộng</div>');
  assert.equal(of(muc, 'trang-cuon-ngang').length, 1, JSON.stringify(muc));
  assert.equal(of(muc, 'trang-cuon-ngang')[0].px, 210);
});

test('2. khối bị khung ẩn phần tràn cắt; khung cuộn và chữ có "…" thì không', async () => {
  const wide = '<table style="width:400px"><tr><td>cột một</td><td>cột hai</td></tr></table>';
  assert.equal(of(await measure(`<div style="width:200px;overflow:hidden">${wide}</div>`), 'khoi-bi-cat').length, 1);
  assert.equal(of(await measure(`<div style="width:200px;overflow:clip">${wide}</div>`), 'khoi-bi-cat').length, 1);
  assert.equal(of(await measure(`<div style="width:200px;overflow-x:auto">${wide}</div>`), 'khoi-bi-cat').length, 0);
  const ellipsis = 'style="width:100px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"';
  assert.equal(of(await measure(`<div ${ellipsis}>một dòng chữ dài hơn hẳn bề ngang của ô này</div>`), 'khoi-bi-cat').length, 0);
  assert.equal(of(await measure(`<div ${ellipsis}><a href="#">một dòng chữ dài hơn hẳn bề ngang của ô này</a></div>`), 'khoi-bi-cat').length, 0);
  assert.equal(of(await measure('<div style="width:100px;overflow:hidden;white-space:nowrap">một dòng chữ dài hơn hẳn bề ngang của ô này</div>'), 'khoi-bi-cat').length, 1);
});

test('3. hai thanh cuộn ngang lồng nhau: chỉ khi trang cũng cuộn, hoặc khung cuộn nằm trong khung cuộn', async () => {
  const inner = '<div style="width:300px;overflow-x:auto"><div style="width:900px">dài</div></div>';
  const both = await measure(`<div style="width:600px">${inner}</div>`);
  assert.equal(of(both, 'cuon-long').length, 1, JSON.stringify(both));
  assert.equal(of(both, 'trang-cuon-ngang').length, 1);
  assert.equal(of(await measure(`<div style="width:360px">${inner}</div>`), 'cuon-long').length, 0, 'khung cuộn một mình là chủ đích');
  const nested = await measure(`<div style="width:360px;overflow-x:auto"><div style="width:700px"><div style="width:300px;overflow-x:auto"><div style="width:900px">dài</div></div></div></div>`);
  assert.equal(of(nested, 'cuon-long').length, 1, JSON.stringify(nested));
});

test('4. nút ngoài khung nhìn hoặc ngoài khung chứa; trong khung cuộn thì không', async () => {
  const out = await measure('<button style="position:absolute;left:350px;width:100px">Ghi phiếu thu</button>');
  assert.equal(of(out, 'ngoai-khung').length, 1, JSON.stringify(out));
  assert.match(out.find(m => m.loai === 'ngoai-khung').ghiChu, /ngoài khung nhìn/);
  const cut = await measure('<div style="width:200px;overflow:hidden"><div style="width:400px"><button>Gần</button><button style="margin-left:240px">Xa</button></div></div>');
  assert.equal(of(cut, 'ngoai-khung').length, 1, JSON.stringify(cut));
  assert.equal(of(await measure('<div style="width:200px;overflow-x:auto"><div style="width:400px"><button>Gần</button><button style="margin-left:240px">Xa</button></div></div>'), 'ngoai-khung').length, 0);
  assert.equal(of(await measure('<table style="width:700px"><tr><th>Cột</th><th>Cột xa</th></tr></table>'), 'ngoai-khung').length, 1, 'tiêu đề cột ngoài khung nhìn');
});

test('5. dải tab bị cắt; dải cuộn được thì không, dải cuộn mà ẩn thanh cuộn vẫn tính', async () => {
  const strip = style => `<div style="display:flex;width:200px;${style}">${'<button style="flex:none;width:100px">Tab</button>'.repeat(4)}</div>`;
  const cut = await measure(strip('overflow:hidden'));
  assert.equal(of(cut, 'dai-bi-cat').length, 1, JSON.stringify(cut));
  assert.equal(of(cut, 'ngoai-khung').length, 0, 'mục của dải chỉ tính ở loại dải, không tính lại');
  assert.equal(of(await measure(strip('overflow-x:auto')), 'dai-bi-cat').length, 0);
  assert.equal(of(await measure(strip('overflow-x:auto;scrollbar-width:none')), 'dai-bi-cat').length, 1);
  assert.equal(of(await measure(strip('flex-wrap:wrap')), 'dai-bi-cat').length, 0, 'dải xuống dòng thì không bị cắt');
  const tablist = await measure(`<div role="tablist" style="width:200px;overflow:hidden;white-space:nowrap"><button role="tab" style="width:150px">A</button><button role="tab" style="width:150px">B</button></div>`);
  assert.equal(of(tablist, 'dai-bi-cat').length, 1, JSON.stringify(tablist));
});

test('Thêm: bảng trong khung cuộn chỉ thấy dưới hai phần ba bề rộng, trừ khi ghim cột tên', async () => {
  const frame = (tableW, firstCell = '<td>a</td>') => `<div style="width:300px;overflow-x:auto"><table style="width:${tableW}px"><tr>${firstCell}<td>b</td></tr><tr>${firstCell}<td>c</td></tr></table></div>`;
  assert.equal(of(await measure(frame(900)), 'bang-cuon-hep').length, 1);
  assert.equal(of(await measure(frame(400)), 'bang-cuon-hep').length, 0);
  const pin = '<td style="position:sticky;left:0;background:#fff">a</td>';
  assert.equal(of(await measure(frame(900, pin)), 'bang-cuon-hep').length, 0, 'cột đầu ghim bên trái thì được miễn');
  const stickyNoLeft = '<td style="position:sticky;top:0">a</td>';
  assert.equal(of(await measure(frame(900, stickyNoLeft)), 'bang-cuon-hep').length, 1, 'sticky mà không có left thì không ghim cột');
  // Cột đầu là số thứ tự thì ghim cột hai (Số container ở Sổ khách); dòng cộng gộp cột không có ô tên riêng. Ghim thiếu một dòng thì vẫn báo.
  const second = (cell, last = cell) => `<div style="width:300px;overflow-x:auto"><table style="width:900px"><tr><td>1</td>${cell}<td>b</td></tr><tr><td>2</td>${last}<td>c</td></tr><tr><td colspan="2">Cộng</td><td>d</td></tr></table></div>`;
  assert.equal(of(await measure(second(pin)), 'bang-cuon-hep').length, 0);
  assert.equal(of(await measure(second(pin, '<td>a</td>')), 'bang-cuon-hep').length, 1);
});

test('Phông cố định nạp được ở bản thử: chữ đo bằng DejaVu Sans nhúng sẵn, không phải phông máy', async () => {
  const browser = await launchShared();
  try {
    const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
    await page.setContent(quet.withFixedCss('<!doctype html><html><head><meta charset="utf-8"></head><body><span id="a">Thu tiền</span><b id="b">Thu tiền</b></body></html>'));
    await page.evaluate(() => document.fonts.ready);
    const got = await page.evaluate(() => ({
      family: getComputedStyle(document.body).fontFamily,
      loaded: [...document.fonts].filter(f => f.family.includes('QuetPhong') && f.status === 'loaded').map(f => f.weight).sort(),
      regular: document.getElementById('a').getBoundingClientRect().width,
      bold: document.getElementById('b').getBoundingClientRect().width,
    }));
    assert.match(got.family, /^QuetPhong/);
    assert.equal(got.loaded.length, 2, `cả hai mặt chữ phải nạp: ${JSON.stringify(got)}`);
    // Số đo ghi theo DejaVu Sans (không phụ thuộc hệ điều hành): đổi phông hay bản phông thì số này đổi và baseline phải làm lại.
    assert.ok(Math.abs(got.regular - 65.84) < 1 && Math.abs(got.bold - 74.64) < 1, JSON.stringify(got));
  } finally {
    await browser.close();
  }
});

test('Quét cả web ở ba cỡ màn: không vượt mức trần, mức trần không còn dư', { timeout: 300_000 }, async t => {
  const browser = await launchShared();
  try {
    const { results, chuaQuet, loaiTru } = await quet.scanAll(browser);
    t.diagnostic(`đã quét ${results.length} lượt; loại trừ: ${loaiTru.join(', ')}`);
    const baseline = JSON.parse(fs.readFileSync(quet.BASELINE, 'utf8'));
    const { over, under, hong } = quet.compare(results, baseline);
    const report = [
      ...chuaQuet.map(file => `Trang ${file} chưa có dữ liệu giả và chưa nằm trong LOAI_TRU (scripts/quet-bo-cuc.js).`),
      ...hong.map(line => `HỎNG ${line}`),
      ...over.map(quet.describeOver),
      ...under.map(quet.describeUnder),
      ...(under.length ? ['Đã giảm: chạy `node scripts/quet-bo-cuc.js --update` rồi commit scripts/quet-bo-cuc-baseline.json.'] : []),
      ...(over.length ? ['Lỗi bố cục mới: sửa trang cho khỏi tràn/khuất ở các cỡ trên (docs/development.md, mục "Quét bố cục cả web").'] : []),
    ];
    assert.equal(report.length, 0, `\n${report.join('\n')}`);
  } finally {
    await browser.close();
  }
});
