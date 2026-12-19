const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');
const { soiMot, quaChu, giuNguyen } = require('../../scripts/soi-web-that.js');

// Lệnh soi web thật (scripts/soi-web-that.js) trên một máy chủ giả: không lệnh nào ngoài GET tới được máy chủ, không chữ nào của màn ra
// ngoài, ảnh chỉ có khi đã xáo chữ. Tên và số bên dưới đều bịa.
const TEN = 'Khách Bịa Số Một', TIEN = '12345678';
const PAGE = `<!doctype html><meta charset="utf-8"><style>.o::after{content:attr(data-ten)}h3{width:60px}</style>
<h1>Thông tin cty</h1><ul>${`<li class="khach"><h3>${TEN} Tên Rất Dài</h3><p style="height:900px">${TIEN}</p></li>`.repeat(6)}</ul>
<button aria-label="Sửa ${TEN}" style="color:#999;background:#aaa">Sửa</button><i class="o" data-ten="${TEN}"></i><input value="${TEN}">
<script>fetch('/api/ghi',{method:'POST',body:'x'}).catch(()=>{});fetch('/api/v7/presence').catch(()=>{});fetch('/api/doc');
fetch('http://khac.test/').catch(()=>{});if(location.search==='?nhay')setInterval(()=>{document.querySelector('h3').textContent='${TEN} '+Math.random()},5)</script>`;

async function withServer(fn) {
  const calls = [];
  const server = http.createServer((request, response) => {
    calls.push(`${request.method} ${request.url}`);
    if (request.url === '/hong') { response.writeHead(500); return response.end(TEN); }
    response.writeHead(200, { 'Content-Type': request.url.startsWith('/api') ? 'application/json' : 'text/html; charset=utf-8' });
    return response.end(request.url.startsWith('/api') ? '{}' : PAGE);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared(), folder = fs.mkdtempSync(path.join(os.tmpdir(), 'soi-'));
  try { await fn(browser, `http://127.0.0.1:${server.address().port}`, calls, folder); } finally { await browser.close(); server.close(); fs.rmSync(folder, { recursive: true }); }
}

test('soi web thật: chỉ GET tới máy chủ, kết quả không có chữ nào của màn, thấy mục cao hơn một màn và tên rớt dòng', () => withServer(async (browser, goc, calls, folder) => {
  const anh = path.join(folder, 'a.png');
  const out = await soiMot(browser, goc, '/', [1265, 560], { anh });
  assert.deepEqual(calls.filter(call => !call.startsWith('GET') || call.includes('presence')), []);
  assert.ok(calls.includes('GET /api/doc'));
  assert.equal(out.chan, 3, 'POST, presence và máy chủ khác bị chặn');
  assert.deepEqual([out.do.muc['cao-qua-man | li.khach'].n, out.do.muc['ten-rot-dong | h3'].n], [6, 6]);
  assert.ok(Object.keys(out.do.muc).some(key => key === 'tuong-phan | button'));
  assert.doesNotMatch(JSON.stringify(out), new RegExp(`Bịa|${TIEN}|Sửa`));
  assert.equal(out.anh, true);
  assert.ok(fs.statSync(anh).size > 1000);
  assert.deepEqual(await soiMot(browser, goc, '/hong', [1265, 560]), { loi: 'máy chủ trả 500' });
}));

test('soi web thật: ảnh chỉ chụp sau khi xáo chữ, ô nhập và chữ do CSS in ra; trang tự vẽ lại giữa chừng thì không có ảnh', () => withServer(async (browser, goc, calls, folder) => {
  const context = await browser.newContext(), page = await context.newPage();
  await page.goto(goc);
  const giu = (await page.evaluate(quaChu, null)).filter(giuNguyen);
  assert.ok(giu.includes('Thông tin cty'));
  const sau = await page.evaluate(quaChu, giu);
  assert.ok(sau.includes('Thông tin cty'), 'nhãn có sẵn trong mã nguồn giữ nguyên');
  assert.equal(sau.filter(text => text.includes('Bịa') || text.includes(TIEN)).length, 0);
  const man = await page.evaluate(() => [document.body.innerText, document.querySelector('input').value, getComputedStyle(document.querySelector('.o'), '::after').content].join('|'));
  assert.doesNotMatch(man, new RegExp(`Bịa|${TIEN}`));
  await context.close();
  const anh = path.join(folder, 'b.png');
  assert.equal((await soiMot(browser, goc, '/?nhay', [390, 844], { anh })).anh, false);
  assert.equal(fs.existsSync(anh), false);
}));
