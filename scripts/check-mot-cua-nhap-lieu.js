#!/usr/bin/env node
// Một cửa cho nhập liệu Sổ khách (NHAP-LIEU-01 chặng 6): số gõ vào ô chỉ được gửi ở một file, con trỏ giữa các ô số chỉ do một file dời.
//
//   node scripts/check-mot-cua-nhap-lieu.js            kiểm
//   node scripts/check-mot-cua-nhap-lieu.js --update   hạ mức trần về số hiện tại (chỉ hạ, không nâng)
//
// Lý do tồn tại: gần 20 thẻ lỗi nhập liệu cùng một gốc là nhiều file cùng gửi lệnh ghi ô và cùng kéo con trỏ, nên sửa chỗ này hỏng chỗ kia.
// Hai loại, đọc trên cây cú pháp chứ không dò chữ, nên đổi cách xuống dòng hay viết `o['focus']()` vẫn thấy:
//   ghi      tên lệnh hay đường dẫn của một lệnh ghi ô (đơn giá, phụ phí, nội địa, ngày). Chỉ `so-khach-v7-loi-gui.js` được có.
//   con-tro  lấy `focus` của một nút, `.select()`, `.setSelectionRange()`, `autofocus` trong HTML. Hộp và khung khác của trang vẫn cần, nên
//            từng file có mức trần, chỉ được giảm. File mới có trần 0. `so-khach-v7-loi-dom.js` không giới hạn.
// Mức trần ở `mot-cua-nhap-lieu-baseline.json`. Ranh giới của bốn file lõi (lõi không chạm trang, không hẹn giờ…) nằm ở `eslint.config.js`.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { Linter } = require('eslint');

const PREVIEW = path.resolve(__dirname, '..', 'cong-no-web-handoff', 'preview');
const BASELINE = path.join(__dirname, 'mot-cua-nhap-lieu-baseline.json');
const KINDS = { ghi: 'chỗ gọi lệnh ghi ô ngoài tầng gửi', 'con-tro': 'chỗ kéo con trỏ ngoài lớp nối trang' };
const MO = { ghi: ['so-khach-v7-loi-gui.js', 'so-khach-v7-model.js'], 'con-tro': ['so-khach-v7-loi-dom.js'] };   // file được làm việc đó; model chỉ vá bản sổ đang hiện, không gửi gì

// Lệnh ghi một ô, theo tên ở bảng ACTIONS của so-khach-v7-api.js. `price` trùng tên cột ở vài chỗ nên chỉ tính khi là tên lệnh (bên dưới).
const LENH = new Set(['tripDomestic', 'feeAdd', 'feeSet', 'feeReplace', 'feeVoid', 'tripInfo', 'legacyEdit']);
const DUONG = /^\/api\/v7\/(?:trips\/(?:price|domestic|info|fees\/(?:set|add|replace|void|void-many))|legacy\/edit)$/;
// Đường dẫn ghép bằng mẫu chuỗi (`/api/v7/trips/${việc}`): không biết ghép ra gì thì coi là đường ghi.
const DUONG_GHEP = /^\/api\/v7\/(?:trips|legacy)\//;
const GUI = new Set(['submit', 'submitSeries', 'quick', 'post', 'save', 'send']);

const ten = node => (node?.type === 'ChainExpression' ? ten(node.expression) : node?.type === 'Identifier' ? node.name
  : node?.type === 'MemberExpression' ? (node.computed ? (node.property.type === 'Literal' ? String(node.property.value) : '') : node.property.name) : '');

// Chỗ nhận tên lệnh: tham số đầu của một hàm gửi, hay của hàm nào nhận thêm thân lệnh. patchLedger nhận tên lệnh ở tham số sau nên không dính; hàm
// khác đặt tên patch… thì vẫn tính, kẻo một hàm bọc đổi tên là lọt.
const choLenh = at => at.parent.type === 'CallExpression' && at.parent.arguments[0] === at && (GUI.has(ten(at.parent.callee)) || at.parent.arguments.length > 1);
// Lệnh `price`, kể cả khi nằm trong `điều kiện ? 'price' : …`: ở chỗ nhận tên lệnh, `action: 'price'`, biến tên action, cặp ['price', thân lệnh], hay
// một biến giữ nó rồi được đưa vào chỗ nhận tên lệnh.
const laLenhGia = (node, scope) => {
  if (node.value !== 'price') return false;
  let at = node;
  while ((at.parent.type === 'ConditionalExpression' && at.parent.test !== at) || at.parent.type === 'LogicalExpression') at = at.parent;
  const up = at.parent;
  if (up.type === 'CallExpression') return choLenh(at);
  const bien = up.type === 'VariableDeclarator' && up.init === at ? ten(up.id) : up.type === 'AssignmentExpression' && up.right === at ? ten(up.left) : '';
  for (let s = bien && scope; s; s = s.upper) if (s.set.has(bien)) { if (s.set.get(bien).references.some(ref => choLenh(ref.identifier))) return true; break; }
  if (up.type === 'ArrayExpression') return up.elements[0] === at && ['ObjectExpression', 'Identifier'].includes(up.elements[1]?.type);
  return (up.type === 'Property' && up.value === at && ten(up.key) === 'action') || (up.type === 'VariableDeclarator' && ten(up.id) === 'action')
    || (up.type === 'AssignmentExpression' && up.right === at && ten(up.left) === 'action');
};

const plugin = { rules: { 'mot-cua': { meta: { type: 'problem', schema: [] }, create(context) {
  const bao = (node, kind) => context.report({ node, message: kind });
  // patchLedger(bản sổ, 'feeSet', …) của so-khach-v7-model.js chỉ vá bản đang hiện, không gửi gì.
  const vaSo = node => node.parent.type === 'CallExpression' && ten(node.parent.callee) === 'patchLedger' && node.parent.arguments[0] !== node;
  // api.loi.lost({ path, … }) ghi một số chưa lưu vào danh sách "Chưa lưu", không gửi gì: path ở đó chỉ để nói là việc nào.
  const chiKe = node => {
    const thuoc = node.parent.type === 'TemplateLiteral' ? node.parent.parent : node.parent;
    return thuoc.type === 'Property' && ten(thuoc.key) === 'path' && thuoc.parent.parent.type === 'CallExpression' && ten(thuoc.parent.parent.callee) === 'lost';
  };
  return {
    Literal(node) {
      if (typeof node.value !== 'string') return;
      if ((DUONG.test(node.value) && !chiKe(node)) || laLenhGia(node, context.sourceCode.getScope(node)) || (LENH.has(node.value) && !vaSo(node))) bao(node, 'ghi');
      if (/\bautofocus\b/.test(node.value)) bao(node, 'con-tro');
    },
    TemplateElement(node) {
      if (DUONG_GHEP.test(node.value.raw) && node === node.parent.quasis[0] && !chiKe(node)) bao(node, 'ghi');
      if (/\bautofocus\b/.test(node.value.raw)) bao(node, 'con-tro');
    },
    MemberExpression(node) {
      const name = ten(node);
      if (name === 'focus') bao(node, 'con-tro');
      if ((name === 'select' || name === 'setSelectionRange') && node.parent.type === 'CallExpression' && node.parent.callee === node) bao(node, 'con-tro');
    },
    // const { focus } = nút: cũng là lấy con trỏ.
    'ObjectPattern > Property[key.name="focus"]'(node) { bao(node, 'con-tro'); },
  };
} } } };

/** Các chỗ trong một file: [{ line, kind }]. File không đọc được cú pháp thì ném lỗi, không coi là sạch. */
function places(name, text) {
  const messages = new Linter().verify(text, [{ files: ['**/*.js'], plugins: { nhap: plugin }, rules: { 'nhap/mot-cua': 'error' },
    languageOptions: { ecmaVersion: 2024, sourceType: 'commonjs' }, linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'off' } }], { filename: name });
  const hong = messages.find(m => m.fatal);
  if (hong) throw Error(`${name} dòng ${hong.line}: ${hong.message}`);
  return messages.filter(m => m.ruleId === 'nhap/mot-cua').map(m => ({ line: m.line, kind: m.message })).filter(p => !MO[p.kind].includes(name));
}

/** files: [{ name, text }] → { [file]: { ghi: n, 'con-tro': n, places } }, chỉ file có chỗ nào đó. */
function measure(files) {
  const out = {};
  for (const { name, text } of files) {
    const found = places(name, text);
    if (found.length) out[name] = { ...Object.fromEntries(Object.keys(KINDS).map(k => [k, found.filter(p => p.kind === k).length])), places: found };
  }
  return out;
}

/** So với mức trần. File chưa có trong mức trần có trần 0. */
function compare(measured, baseline) {
  const over = [], under = [];
  for (const file of [...new Set([...Object.keys(measured), ...Object.keys(baseline)])].sort()) {
    for (const kind of Object.keys(KINDS)) {
      const now = measured[file]?.[kind] ?? 0, cap = baseline[file]?.[kind] ?? 0;
      if (now > cap) over.push({ file, kind, now, cap, lines: measured[file].places.filter(p => p.kind === kind).map(p => p.line) });
      else if (now < cap) under.push({ file, kind, now, cap });
    }
  }
  return { over, under };
}

const toBaseline = measured => Object.fromEntries(Object.keys(measured).sort().map(file => [file,
  Object.fromEntries(Object.keys(KINDS).filter(k => measured[file][k]).map(k => [k, measured[file][k]]))]));

// Mã của trang Sổ khách. Gói dựng sẵn đếm trùng, file test và trang giả không chạy trên web. so-khach-v7-api.js là nơi khai bảng lệnh.
const shippedFiles = () => fs.readdirSync(PREVIEW)
  .filter(name => /^so-khach-v7-.*\.js$/.test(name) && !/^so-khach-v7-(pack|browser-world|fixture|api)\.js$/.test(name)).sort()
  .map(name => ({ name, text: fs.readFileSync(path.join(PREVIEW, name), 'utf-8') }));

function main() {
  const measured = measure(shippedFiles()), lanDau = !fs.existsSync(BASELINE);
  const { over, under } = compare(measured, lanDau ? {} : JSON.parse(fs.readFileSync(BASELINE, 'utf-8')));
  const update = process.argv.includes('--update');
  if (!(update && lanDau)) {
    for (const o of over) console.error(`cong-no-web-handoff/preview/${o.file}: ${KINDS[o.kind]} ${o.now} > mức trần ${o.cap} (dòng ${o.lines.join(', ')})`);
    if (over.length) {
      console.error('\nSố gõ vào ô đi qua lõi: gọi ý định của so-khach-v7-loi-nhap.js, để so-khach-v7-loi-gui.js gửi và so-khach-v7-loi-dom.js dời con trỏ'
        + ' (specs/so-khach-loi-nhap.md mục 5). Mức trần không nâng.');
      return 1;
    }
  }
  if (update) {
    fs.writeFileSync(BASELINE, `${JSON.stringify(toBaseline(measured), null, 2)}\n`);
    console.log(`một cửa nhập liệu: đã ghi mức trần (${under.length} mục hạ)`);
    return 0;
  }
  for (const u of under) console.error(`cong-no-web-handoff/preview/${u.file}: ${KINDS[u.kind]} còn ${u.now}, mức trần ${u.cap}: tốt, hạ mức trần`);
  if (under.length) { console.error('\nĐã giảm: chạy `node scripts/check-mot-cua-nhap-lieu.js --update` rồi commit file mức trần.'); return 1; }
  const tong = kind => Object.values(measured).reduce((sum, file) => sum + file[kind], 0);
  console.log(`một cửa nhập liệu: không vượt mức trần (${Object.keys(KINDS).map(k => `${k} ${tong(k)}`).join(', ')})`);
  return 0;
}

if (require.main === module) process.exitCode = main();
module.exports = { places, measure, compare, toBaseline, KINDS };
