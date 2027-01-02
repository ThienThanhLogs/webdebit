// Chốt kiến trúc nhập liệu phải ĐỎ khi có người mở một đường ghi ngoài tầng gửi, kể cả viết vòng. Ca nào ở đây không đỏ nữa là chốt đã hỏng.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { ESLint } = require('eslint');
const { places, measure, compare, toBaseline } = require('./check-mot-cua-nhap-lieu.js');

const kinds = (code, name = 'so-khach-v7-x-ui.js') => places(name, code).map(p => p.kind);

test('ghi ô ngoài tầng gửi: gọi thẳng, qua hàm bọc, qua bảng lệnh, qua đường dẫn đều thấy', () => {
  for (const code of [
    "api.quick('feeSet', f);", "api.submit('price', f);", "submit('price', f);", "save('tripInfo', f);", "api?.quick('legacyEdit', f);",
    "const command = { action: 'price', fields };", "const command = { action: 'feeReplace', fields };", "const a = trip ? 'tripDomestic' : 'legacyEdit';",
    "fetch('/api/v7/trips/price', o);", "post('/api/v7/trips/fees/void-many', o);", "post('/api/v7/legacy/edit', o);",
  ]) assert.ok(kinds(code).includes('ghi'), code);
  assert.deepEqual(kinds("const a = trip ? 'tripDomestic' : 'legacyEdit';"), ['ghi', 'ghi']);
  // Review vòng cuối: đường dẫn ghép bằng mẫu chuỗi, tên lệnh giữ trong một biến tên bất kỳ, hàm bọc đặt tên patch….
  for (const code of ['post(`/api/v7/trips/price`, o);', 'fetch(`/api/v7/trips/${viec}`, o);', 'post(`/api/v7/legacy/${viec}`, o);', "const lenh = 'price'; api.quick(lenh, f);",
    "let viec; viec = co ? 'price' : khac; gui(viec, than);", "const ten = 'price'; function bam() { luu(ten, than); }", "patchGia('price', f);", "patchNgay('feeSet', f);", "patchNgay(data, 'feeSet', f);", 'api.gui({ path: `/api/v7/trips/fees/${loai}` });', "lost(post('/api/v7/trips/price', o));"]) assert.deepEqual(kinds(code), ['ghi'], code);
  // Lệnh giá trùng tên cột nên dễ lọt: hàm bọc đặt tên riêng, cặp [lệnh, thân], biến giữ tên lệnh.
  for (const code of ["quickSave('price', { trip_id: 1 }, nhan);", "ghiNen('price', than);", "const [action, f] = trip ? ['price', { trip_id: 1 }] : other;", "const action = !fee ? 'price' : other;",
    "action = 'price';", "gui(co ? 'price' : khac, than);", "const command = { action: fee ? khac : 'price' };"]) assert.deepEqual(kinds(code), ['ghi'], code);
});

test('ghi ô: không bắt nhầm tên cột, vá bản sổ đang hiện, lệnh không phải ô', () => {
  for (const code of ["const key = fee ? 'domestic' : 'price';", "halt = { col: 'price', end: true };", "stop('price');", "const presets = [['price', 'Đơn giá', { price: true }]];", "put(row, 'price', v);",
    "model.patchLedger(data, 'price', f);", "const col = 'price'; row[col] = v; put(row, col, v); mo(col);", 'const key = `trips/${id}`;', "api.loi.lost({ path: `/api/v7/trips/fees/${loai}`, label }, [], null);", "const action = loai === 'price' ? 'receipt' : 'offset';", "if (stop === 'price') go();", "columns.includes('price');", "model.patchLedger(data, 'feeSet', f);", "api.submit('receipt', f);", "post('/api/v7/receipts', o);"]) {
    assert.deepEqual(kinds(code), [], code);
  }
});

test('con trỏ: gọi thẳng, qua ngoặc vuông, mượn hàm, tách biến, autofocus đều thấy', () => {
  for (const code of ['td.focus();', 'td?.focus({ preventScroll: true });', "td['focus']();", 'HTMLElement.prototype.focus.call(td);', 'const go = td.focus;',
    'const { focus } = td;', 'input.select();', 'input.setSelectionRange(0, 2);', 'td.innerHTML = `<input autofocus value="${v}">`;', "html = '<input autofocus>';"]) {
    assert.deepEqual(kinds(code), ['con-tro'], code);
  }
  assert.deepEqual(kinds('const s = { select: 1 }; s.select = 2; td.closest("td").blur();'), []);
});

test('chú thích tắt lint không mở được cửa; mã hỏng cú pháp không được coi là sạch', () => {
  assert.deepEqual(kinds('/* eslint-disable */ td.focus(); // eslint-disable-line'), ['con-tro']);
  assert.throws(() => kinds('td.focus(;'), /so-khach-v7-x-ui\.js dòng 1/);
});

test('chỉ đúng file được giao mới được làm việc của nó', () => {
  assert.deepEqual(kinds("call('/api/v7/trips/price', y); td.focus();", 'so-khach-v7-loi-gui.js'), ['con-tro']);
  assert.deepEqual(kinds("call('/api/v7/trips/price', y); td.focus();", 'so-khach-v7-loi-dom.js'), ['ghi']);
});

test('mức trần: file mới có trần 0, tăng thì đỏ, giảm thì đòi hạ trần', () => {
  const do1 = text => measure([{ name: 'so-khach-v7-a-ui.js', text }]);
  const tran = toBaseline(do1('td.focus(); td.focus();'));
  assert.deepEqual(tran, { 'so-khach-v7-a-ui.js': { 'con-tro': 2 } });
  assert.equal(compare(do1('td.focus();'), {}).over.length, 1);
  assert.deepEqual(compare(do1('td.focus(); td.focus(); td.focus();'), tran).over.map(o => [o.now, o.cap, o.lines]), [[3, 2, [1, 1, 1]]]);
  assert.deepEqual(compare(do1("td.focus(); td.focus(); api.quick('feeSet', f);"), tran).over.map(o => o.kind), ['ghi'], 'bớt chỗ này không bù được chỗ kia');
  assert.deepEqual(compare(do1(''), tran), { over: [], under: [{ file: 'so-khach-v7-a-ui.js', kind: 'con-tro', now: 0, cap: 2 }] });
});

test('ranh giới bốn file lõi trong eslint.config.js: mỗi điều cấm đều đỏ', async () => {
  const cwd = path.resolve(__dirname, '..'), eslint = new ESLint({ cwd });
  const cam = async (file, code) => (await eslint.lintText(`'use strict';\nmodule.exports = (api, td, y, e) => { ${code} };\n`, { filePath: path.join(cwd, `cong-no-web-handoff/preview/so-khach-v7-loi-${file}.js`) }))[0]
    .messages.filter(m => /^no-restricted/.test(m.ruleId)).length > 0;
  const CAM = {
    nhap: ['document.body', 'window.x()', 'fetch("/x")', 'Date.now()', 'new Date()', 'Math.random()', 'setTimeout(y, 1)', 'globalThis.fetch()', 'td.focus()', 'api.submit("price")'],
    gui: ['document.body', 'fetch("/x")', 'setTimeout(y, 1)', 'api.submit("price")', 'api.quick("price")', 'td.focus()', 'y.saw = null', 'y.saw.vnd = "1"'],
    dom: ['fetch("/x")', 'api.submit("price")', 'api.quick("price")', 'api.submitSeries("price", [])', 'api.cellRun(y)'],
    ve: ['fetch("/x")', 'api.submit("price")', 'api.cellRun(y)'],
  };
  for (const [file, codes] of Object.entries(CAM)) for (const code of codes) assert.ok(await cam(file, code), `loi-${file}: ${code}`);
  for (const [file, code] of [['dom', 'td.focus(); document.body; window.x'], ['gui', 'api.cellRun(y); const saw = { ...y.saw }; return saw'], ['nhap', 'return y.saw']]) {
    assert.equal(await cam(file, code), false, `loi-${file} được phép: ${code}`);
  }
});
