const test = require("node:test");
const assert = require("node:assert/strict");
const { measure, compare, toBaseline, kindsOf, offBreakpoints } = require("./check-css-tokens.js");

const kinds = (prop, value) => kindsOf({ prop, value });

test("màu: tính hex/rgb/hsl ngoài biến; trắng, đen, khai báo biến không tính", () => {
  assert.deepEqual(kinds("color", "#1a1a19"), ["mau"]);
  assert.deepEqual(kinds("box-shadow", "0 1px 3px rgba(0,0,0,.1), 0 0 0 1px #d7dce3"), ["mau", "mau"]);
  assert.deepEqual(kinds("background", "hsl(210 40% 96%)"), ["mau"]);
  assert.deepEqual(kinds("color", "#fff"), []);
  assert.deepEqual(kinds("color", "var(--ink)"), []);
  assert.deepEqual(kinds("--brand", "#2a78d6"), []);
});

test("cỡ chữ: ngoài thang thì tính, kể cả rem và trong `font:`; số sau / là chiều cao dòng", () => {
  assert.deepEqual(kinds("font-size", "13.5px"), ["chu"]);
  assert.deepEqual(kinds("font-size", "1.0625rem"), ["chu"]);
  assert.deepEqual(kinds("font", '600 17px/1.4 "Segoe UI"'), ["chu"]);
  assert.deepEqual(kinds("font", '15px/22px "Segoe UI"'), []);
  assert.deepEqual(kinds("font-size", "14px"), []);
  assert.deepEqual(kinds("font-size", "inherit"), []);
});

test("bo góc: số tự đặt thì tính; var, 0, 50%, viên thuốc không tính", () => {
  assert.deepEqual(kinds("border-radius", "6px"), ["bo"]);
  assert.deepEqual(kinds("border-top-left-radius", "4px"), ["bo"]);
  assert.deepEqual(kinds("border-radius", "var(--radius)"), []);
  assert.deepEqual(kinds("border-radius", "0"), []);
  assert.deepEqual(kinds("border-radius", "50%"), []);
  assert.deepEqual(kinds("border-radius", "999px"), []);
});

test("viền một bên: từ 2px thì tính; 1px, 0, transparent không tính", () => {
  assert.deepEqual(kinds("border-left", "3px solid var(--accent)"), ["vien"]);
  assert.deepEqual(kinds("border-inline-start", "4px solid var(--critical)"), ["vien"]);
  assert.deepEqual(kinds("border-left", "1px solid var(--line)"), []);
  assert.deepEqual(kinds("border-right", "0"), []);
  assert.deepEqual(kinds("border-left", "3px solid transparent"), []);
});

test("điểm gãy: chỉ max-width 760/1100/1599 và min-width 761/1101/1600 tính bằng px là trong bộ", () => {
  assert.deepEqual(offBreakpoints("(max-width:760px)"), []);
  assert.deepEqual(offBreakpoints("screen and (min-width: 761px) and (max-width: 1100px)"), []);
  assert.deepEqual(offBreakpoints("(min-width:1101px) and (max-width:1599px), (min-width:1600px)"), []);
  assert.deepEqual(offBreakpoints("(max-width:900px)"), ["max-width:900px"]);
  // Đúng số nhưng sai chiều: max-width:761px gãy lệch 1px so với mọi file khác.
  assert.deepEqual(offBreakpoints("(max-width:761px)"), ["max-width:761px"]);
  assert.deepEqual(offBreakpoints("(min-width:760px) and (max-width:1100px)"), ["min-width:760px"]);
  assert.deepEqual(offBreakpoints("(max-width:47.5em)"), ["max-width:47.5em"]);
  assert.deepEqual(offBreakpoints("(max-width:760.5px)"), ["max-width:760.5px"]);
  // Không phải điều kiện bề rộng thì không xét.
  assert.deepEqual(offBreakpoints("print"), []);
  assert.deepEqual(offBreakpoints("(prefers-reduced-motion:reduce) and (max-height:500px)"), []);
});

test("điểm gãy: cú pháp khoảng không lách được luật", () => {
  assert.deepEqual(offBreakpoints("(width <= 760px)"), []);
  assert.deepEqual(offBreakpoints("(761px <= width <= 1100px)"), []);
  assert.deepEqual(offBreakpoints("(width >= 1101px)"), []);
  assert.deepEqual(offBreakpoints("(width <= 900px)"), ["max-width:900px"]);
  assert.deepEqual(offBreakpoints("(600px <= width)"), ["min-width:600px"]);
  assert.deepEqual(offBreakpoints("(width < 761px)"), ["width < 761px"]);
  // Phép so sánh thường trong JavaScript không phải câu media.
  assert.deepEqual(offBreakpoints("if (!(width > 0)) width = 1; const low = (whole < width * 0.95 ? -1 : 0);"), []);
});

test("điểm gãy: đo @media trong CSS và <style>, chuỗi bề rộng trong JavaScript; @container và chú thích không tính", () => {
  const got = measure([
    { name: "a.css", text: "@media (max-width:760px){.a{color:var(--ink)}}\n@media (max-width:700px){.a{margin:0}}\n/* @media (max-width:640px){} */\n@container (min-width:24px){.b{margin:0}}" },
    { name: "p.html", text: "<style>\n@media (min-width:1180px) and (max-width:1279px){.s{margin:0}}\n</style>" },
    { name: "a-ui.js", text: "const narrow = matchMedia('(max-width: 760px)');\nconst QUERY = '(max-width:900px)';\n/* (max-width:640px) */\nconst calm = matchMedia('(prefers-reduced-motion: reduce)');" },
    { name: "sach.js", text: "const narrow = () => matchMedia('(max-width: 760px)').matches;" },
  ]);
  assert.deepEqual(got["a.css"].counts, { gay: 1 });
  assert.deepEqual(got["a.css"].places, [{ line: 2, selector: "@media max-width:700px", kind: "gay" }]);
  assert.deepEqual(got["p.html"].counts, { gay: 2 });
  assert.deepEqual(got["p.html"].places.map((p) => `${p.line} ${p.selector}`), ["2 @media min-width:1180px", "2 @media max-width:1279px"]);
  assert.deepEqual(got["a-ui.js"].places, [{ line: 2, selector: "JavaScript max-width:900px", kind: "gay" }]);
  assert.equal(got["sach.js"], undefined);
  // File JavaScript chỉ xét điểm gãy: màu viết trong chuỗi không tính là màu của CSS.
  assert.equal(measure([{ name: "mau.js", text: "el.style.color = '#123456';" }])["mau.js"], undefined);
});

test("đo cả <style>, style= trong HTML; chú thích không tính", () => {
  const got = measure([
    { name: "a.css", text: ".x{color:#123456;border-radius:6px}\n/* .y{color:#abcdef} */" },
    { name: "p.html", text: '<style>\n.s{font-size:17px}\n</style>\n<b style="color:#c00">x</b>' },
    { name: "sach.css", text: ".z{color:var(--ink);border-radius:var(--radius)}" },
  ]);
  assert.deepEqual(got["a.css"].counts, { mau: 1, bo: 1 });
  assert.deepEqual(got["p.html"].counts, { chu: 1, mau: 1 });
  assert.deepEqual(
    got["p.html"].places.map((p) => `${p.line} ${p.selector} ${p.kind}`),
    ["2 .s chu", '4 style="…" mau'],
  );
  assert.equal(got["sach.css"], undefined);
});

test("so mức trần: vượt là lỗi, giảm cũng báo để hạ mức, file mới có trần 0", () => {
  const measured = measure([
    { name: "cu.css", text: ".a{color:#111;color:#222}\n.b{border-radius:4px}" },
    { name: "moi.css", text: ".c{color:#333}" },
  ]);
  const { over, under } = compare(measured, { "cu.css": { mau: 1, bo: 3 }, "da-xoa.css": { chu: 2 } });
  assert.deepEqual(
    over.map((o) => `${o.file} ${o.kind} ${o.now}>${o.cap}`),
    ["cu.css mau 2>1", "moi.css mau 1>0"],
  );
  assert.deepEqual(
    under.map((u) => `${u.file} ${u.kind} ${u.now}<${u.cap}`),
    ["cu.css bo 1<3", "da-xoa.css chu 0<2"],
  );
});

test("mức trần chỉ ghi loại có số, theo thứ tự tên file", () => {
  const measured = measure([
    { name: "b.css", text: ".a{border-radius:4px}" },
    { name: "a.css", text: ".a{color:#111}" },
  ]);
  assert.deepEqual(toBaseline(measured), { "a.css": { mau: 1 }, "b.css": { bo: 1 } });
  assert.deepEqual(Object.keys(toBaseline(measured)), ["a.css", "b.css"]);
});
