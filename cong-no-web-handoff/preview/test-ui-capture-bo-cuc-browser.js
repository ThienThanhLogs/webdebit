/* Phần đo bố cục của scripts/ui-capture.js: chữ ngắn rớt dòng, khối bị cắt, mép thẻ lệch vài px, thẻ lồng thẻ,
   hai hàng thẻ chia cột khác nhau, số tiền lệch mép phải. Trang tự dựng, bề ngang dư nhiều để không phụ thuộc phông. */
const { test, launchShared } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { auditPage, findings } = require('../../scripts/ui-capture.js');

const CSS = `body{margin:0;font:16px sans-serif;background:#f4f6f8}
.the{box-sizing:border-box;border:1px solid #ccd;border-radius:8px;background:#fff;padding:12px;min-height:60px}
.luoi{display:grid;gap:16px;margin:16px;width:960px}`;

async function measure(body, width = 1280) {
  const browser = await launchShared();
  try {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    await page.setContent(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><style>${CSS}</style></head><body>${body}</body></html>`);
    const audit = await auditPage(page, '');
    return findings({ errors: [], audit, viewport: [width, 800], shot: '' }, false).map(x => x.msg);
  } finally {
    await browser.close();
  }
}

const kinds = (msgs, word) => msgs.filter(m => m.includes(word));

test('Bố cục gọn: thẻ cùng lưới, số cùng mép, chữ một dòng thì không có phát hiện bố cục', async () => {
  const msgs = await measure(`
    <div class="luoi" style="grid-template-columns:2fr 1fr">
      <section class="the"><h2>Còn nợ</h2><div style="text-align:right">1.200.000</div><div style="text-align:right">35.000</div></section>
      <section class="the"><h2>Đã thu</h2></section>
      <section class="the"><button>Ghi phiếu thu</button></section>
      <section class="the"><span style="display:block;width:200px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">Tên khách rất dài cần cắt bằng dấu ba chấm ở cuối ô</span></section>
    </div>`);
  for (const word of ['rớt dòng', 'bị cắt', 'lệch', 'lồng', 'chia cột']) assert.deepEqual(kinds(msgs, word), [], msgs.join('\n'));
});

test('Nút và số tiền rớt dòng là LỖI; nhãn thường rớt dòng là CẢNH BÁO', async () => {
  const msgs = await measure(`
    <button style="width:48px">Ghi phiếu thu</button>
    <div style="width:30px">1.200.000 đ</div>
    <span style="display:inline-block;width:40px">Nợ trước năm</span>`);
  assert.equal(kinds(msgs, 'LỖI rớt dòng').length, 2, msgs.join('\n'));
  assert.ok(msgs.some(m => m.startsWith('CẢNH BÁO rớt dòng') && m.includes('Nợ trước năm')), msgs.join('\n'));
});

test('Khối ẩn phần tràn mà không có "…" là bị cắt', async () => {
  const msgs = await measure('<div class="o" style="width:120px;overflow:hidden;white-space:nowrap">Một dòng chữ dài hơn hẳn bề ngang của ô này</div>');
  assert.equal(kinds(msgs, 'bị cắt').length, 1, msgs.join('\n'));
  assert.ok(kinds(msgs, 'bị cắt')[0].includes('div.o'));
});

test('Hai thẻ cùng cấp lệch mép trái 3px là cảnh báo lệch mép', async () => {
  const msgs = await measure(`
    <section class="the" style="margin:16px;width:400px">A</section>
    <section class="the" style="margin:16px 16px 16px 19px;width:397px">B</section>`);
  assert.ok(msgs.some(m => m.includes('mép trái lệch 3px')), msgs.join('\n'));
});

test('Thẻ trắng nằm trong khung có nền và bo góc là thẻ lồng thẻ', async () => {
  const msgs = await measure(`
    <div class="khung" style="margin:16px;padding:16px;border-radius:8px;background:#e3f0ff;width:600px">
      <section class="the trong">Số liệu</section>
    </div>`);
  assert.ok(msgs.some(m => m.includes('thẻ lồng trong thẻ: section.the nằm trong div.khung')), msgs.join('\n'));
});

test('Hai hàng hai thẻ, hàng trên chia 2:1, hàng dưới chia 1:1 là cảnh báo chia cột khác nhau', async () => {
  const msgs = await measure(`
    <div class="luoi" style="grid-template-columns:2fr 1fr"><section class="the">A</section><section class="the">B</section></div>
    <div class="luoi" style="grid-template-columns:1fr 1fr"><section class="the">C</section><section class="the">D</section></div>`);
  assert.equal(kinds(msgs, 'chia cột khác nhau').length, 1, msgs.join('\n'));
});

test('Hai số tiền trong cùng thẻ lệch mép phải 2px là cảnh báo', async () => {
  const msgs = await measure(`
    <section class="the" style="margin:16px;width:400px">
      <div style="text-align:right">1.200.000</div>
      <div style="text-align:right;padding-right:2px">35.000</div>
    </section>`);
  assert.ok(msgs.some(m => m.includes('mép phải số tiền lệch 2px')), msgs.join('\n'));
});

test('Số nằm dưới cột ghim không bị đem so mép với số đang thấy', async () => {
  const o = (phai, chu, them = '') => `<div style="position:absolute;top:0;right:${phai}px;width:120px;text-align:right;${them}">${chu}</div>`;
  const msgs = await measure(`<section class="the" style="margin:16px;width:400px;position:relative">${o(18, '35.000')}${o(12, '1.200.000', 'background:#fff;z-index:2')}</section>`);
  assert.ok(!msgs.some(m => m.includes('mép phải số tiền')), msgs.join('\n'));
});

test('Dòng ngoài khung nhìn: số dưới cột ghim không bị so mép, số lệch thật vẫn bị nêu', async () => {
  const bang = o => `<div style="height:3000px"></div><div style="width:400px;overflow:auto"><table style="border-collapse:collapse;table-layout:fixed;width:600px"><tr>
    <td style="width:200px">Chuyến</td>${o}</tr></table></div>`;
  const an = await measure(bang(`<td style="width:194px;padding:0;text-align:right">35.000</td><td style="width:200px;padding:0;text-align:right;position:sticky;right:0;background:#fff">1.200.000</td>`));
  assert.ok(!an.some(m => m.includes('mép phải số tiền')), an.join('\n'));
  const lech = await measure(`<div style="height:3000px"></div><section class="the" style="margin:16px;width:400px"><div style="text-align:right">1.200.000</div><div style="text-align:right;padding-right:2px">35.000</div></section>`);
  assert.ok(lech.some(m => m.includes('mép phải số tiền lệch 2px')), lech.join('\n'));
});
