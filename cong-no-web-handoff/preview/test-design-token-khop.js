/* SO-GON-08 gói 4: bảng màu trong mockups/DESIGN.md, cong-no-theme.css (nguồn đúng) và :root của Sổ khách
   (so-khach-v7-priority.css, trang chưa nạp theme) nói cùng tên, cùng giá trị. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
// Biến khai trong khối :root đầu tiên của file CSS (bỏ chú thích).
function rootVars(css) {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '').match(/:root\s*\{([^}]*)\}/)[1];
  return Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
}
const isColor = value => /^#[0-9a-f]{3,8}$/i.test(value);
const theme = rootVars(read('cong-no-theme.css'));
const colors = Object.fromEntries(Object.entries(theme).filter(([, value]) => isColor(value)));

test('DESIGN.md liệt kê đủ màu của cong-no-theme.css, đúng giá trị, không thêm tên lạ', () => {
  const rows = [...read('mockups/DESIGN.md').matchAll(/^\| `(--[\w-]+)` \| `([^`]+)` \|/gm)].map(([, name, value]) => [name, value]);
  assert.deepEqual(Object.fromEntries(rows), colors);
  assert.equal(rows.length, Object.keys(colors).length, 'mỗi token một dòng');
});

test('Sổ khách chép biến của theme cùng giá trị (--head ở Sổ khách là chiều cao, màu đầu bảng là --col-head)', () => {
  const page = rootVars(read('so-khach-v7-priority.css'));
  const differ = Object.keys(theme).filter(name => name in page && name !== '--head' && page[name] !== theme[name])
    .map(name => `${name}: theme ${theme[name]}, Sổ khách ${page[name]}`);
  assert.deepEqual(differ, []);
  assert.equal(page['--col-head'], theme['--head']);
});

// Test trên chỉ bắt lệch giá trị khi biến có ở cả hai nơi. Bo góc nút mà thiếu một bên thì var() rỗng, nút thành góc vuông
// (SO-GON-08 (22)); cùng giá trị thì test trên giữ.
test('--radius-control khai ở cả cong-no-theme.css và :root của Sổ khách', () => {
  assert.ok(theme['--radius-control'], 'cong-no-theme.css thiếu --radius-control');
  assert.ok(rootVars(read('so-khach-v7-priority.css'))['--radius-control'], 'so-khach-v7-priority.css thiếu --radius-control');
});
