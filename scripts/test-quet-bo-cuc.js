// Phần không cần trình duyệt của bộ quét bố cục (scripts/quet-bo-cuc.js): so với mức trần, dựng mức trần, danh sách việc
// quét, hình dạng file mức trần. Phần đo thật nằm ở cong-no-web-handoff/preview/test-quet-bo-cuc-browser.js.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { KINDS, SIZES, BASELINE, LOAI_TRU, plan, compare, toBaseline, describeOver } = require("./quet-bo-cuc.js");

const run = (key, cuoc, counts, extra = {}) => ({ key, cuoc, counts, items: Object.keys(counts).map((loai) => ({ loai, el: "div.x", px: 12, ghiChu: "" })), errors: [], loiBuoc: null, ...extra });

test("lỗi mới (trang chưa có trong mức trần, hoặc vượt số đã ghi) là over, kèm phần tử và số px", () => {
  const baseline = { boQua: [], loi: { "a.html#x": { "390x844": { "khoi-bi-cat": 1 } } } };
  const out = compare([run("a.html#x", "390x844", { "khoi-bi-cat": 2 }), run("b.html#y", "800x900", { "trang-cuon-ngang": 1 })], baseline);
  assert.deepEqual(out.over.map((o) => [o.key, o.cuoc, o.loai, o.now, o.cap]), [["a.html#x", "390x844", "khoi-bi-cat", 2, 1], ["b.html#y", "800x900", "trang-cuon-ngang", 1, 0]]);
  assert.match(describeOver(out.over[1]), /b\.html#y ở 800x900: .* 1 > mức trần 0\n {2}div\.x: thò ra 12px/);
  assert.deepEqual(out.under, []);
});

test("hết lỗi hay ít lỗi hơn mức trần là under; trang biến mất khỏi danh sách quét cũng là under", () => {
  const baseline = { boQua: [], loi: { "a.html#x": { "390x844": { "cuon-long": 2 } }, "gone.html#z": { "800x900": { "ngoai-khung": 1 } } } };
  const out = compare([run("a.html#x", "390x844", { "cuon-long": 1 })], baseline);
  assert.deepEqual(out.over, []);
  assert.deepEqual(out.under.map((u) => [u.key, u.cuoc, u.loai, u.now, u.cap]), [["a.html#x", "390x844", "cuon-long", 1, 2], ["gone.html#z", "800x900", "ngoai-khung", 0, 1]]);
  assert.deepEqual(compare([run("a.html#x", "390x844", { "cuon-long": 1 })], baseline, { partial: true }).under.map((u) => u.key), ["a.html#x"], "quét một phần thì không xét trang khác");
});

test("bằng mức trần thì không có gì; lỗi JS và lượt mạng ngoài là hong, không có mức trần che", () => {
  const baseline = { boQua: [], loi: { "a.html#x": { "390x844": { "dai-bi-cat": 1 } } } };
  assert.deepEqual(compare([run("a.html#x", "390x844", { "dai-bi-cat": 1 })], baseline), { over: [], under: [], hong: [] });
  const bad = compare([run("a.html#x", "390x844", {}, { errors: ["lỗi JS: x is not defined"] })], { boQua: [], loi: {} });
  assert.equal(bad.hong.length, 1);
});

test("bước kịch bản hỏng: chỉ được khi đã ghi trong boQua; hết hỏng thì nhắc hạ boQua", () => {
  const broken = run("a.html#x", "390x844", {}, { loiBuoc: "bước 2 click" });
  assert.equal(compare([broken], { boQua: [], loi: {} }).hong.length, 1);
  assert.deepEqual(compare([broken], { boQua: ["a.html#x@390x844"], loi: {} }), { over: [], under: [], hong: [] });
  const fixed = compare([run("a.html#x", "390x844", {})], { boQua: ["a.html#x@390x844"], loi: {} });
  assert.deepEqual(fixed.under.map((u) => u.loai), ["buoc-bo-qua"]);
});

test("toBaseline chỉ giữ số khác 0, sắp xếp, và ghi lượt bước hỏng vào boQua", () => {
  const out = toBaseline([run("b.html#y", "800x900", { "khoi-bi-cat": 0, "cuon-long": 2 }), run("a.html#x", "390x844", { "trang-cuon-ngang": 1 }), run("a.html#x", "800x900", {}, { loiBuoc: "hỏng" })]);
  assert.deepEqual(out, { boQua: ["a.html#x@800x900"], loi: { "a.html#x": { "390x844": { "trang-cuon-ngang": 1 } }, "b.html#y": { "800x900": { "cuon-long": 2 } } } });
  assert.deepEqual(Object.keys(out.loi), ["a.html#x", "b.html#y"]);
});

test("danh sách quét: mỗi trang có dữ liệu giả được quét; trang không có dữ liệu giả phải nằm trong LOAI_TRU kèm lý do; trạng thái thêm đều có trong bản đồ", () => {
  const { quet, chuaQuet, loaiTru } = plan(); // ném lỗi nếu THEM_TRANG_THAI nêu tên trạng thái không có trong bản đồ màn
  const preview = path.join(__dirname, "..", "cong-no-web-handoff", "preview");
  const all = fs.readdirSync(preview).filter((f) => f.endsWith(".html")).sort();
  assert.deepEqual([...quet.map((p) => p.file), ...chuaQuet, ...loaiTru].sort(), all);
  // Luật: trang .html mới phải có dữ liệu giả hoặc được loại trừ có lý do; không có cả hai thì đỏ.
  assert.deepEqual(chuaQuet, [], `Trang chưa có dữ liệu giả và chưa nằm trong LOAI_TRU: ${chuaQuet.join(", ")}. Viết cong-no-web-handoff/preview/ban-thu-du-lieu/<tên>.js hoặc thêm vào LOAI_TRU trong scripts/quet-bo-cuc.js kèm lý do.`);
  for (const p of quet) assert.ok(fs.existsSync(path.join(preview, "ban-thu-du-lieu", `${p.name}.js`)), p.file);
  // Mục loại trừ phải còn đúng: trang còn tồn tại, lý do đủ dài, và trang đã có dữ liệu giả thì không loại trừ nữa.
  for (const [name, reason] of Object.entries(LOAI_TRU)) {
    assert.ok(all.includes(`${name}.html`), `LOAI_TRU có "${name}" mà preview/ không còn ${name}.html: xóa mục này.`);
    assert.ok(String(reason).trim().length >= 20, `LOAI_TRU "${name}": ghi lý do thật (từ 20 ký tự).`);
    assert.ok(!fs.existsSync(path.join(preview, "ban-thu-du-lieu", `${name}.js`)), `"${name}" đã có dữ liệu giả: bỏ khỏi LOAI_TRU để được quét.`);
  }
  assert.ok(quet.every((p) => p.states[0].macDinh));
});

test("danh sách quét: bước riêng cho màn hẹp chỉ gắn vào trạng thái có thật", () => {
  const { quet } = plan();
  const hep = quet.flatMap((p) => p.states.filter((s) => s.hep).map((s) => `${p.name}#${s.name}`)).sort();
  assert.deepEqual(hep, ["dashboard-v7#3-loc-chong", "hoi-dap#2-man-bang", "hoi-dap#3-man-tong-hop", "hoi-dap#4-man-so-sanh", "so-khach-v7-live#5-doi-soat-hoi-phi"]);
  for (const p of quet) for (const s of p.states) if (s.hep) assert.notDeepEqual(s.hep, s.steps, `${p.name}#${s.name}: bước hẹp trùng bước gốc`);
});

test("file mức trần: khóa trỏ tới trang và trạng thái có thật, cỡ và loại hợp lệ, số nguyên dương", () => {
  const baseline = JSON.parse(fs.readFileSync(BASELINE, "utf8"));
  const { quet } = plan();
  const states = new Set(quet.flatMap((p) => p.states.map((s) => `${p.file}#${s.name}`)));
  const sizes = new Set(SIZES.map((s) => s.join("x")));
  for (const [key, bySize] of Object.entries(baseline.loi)) {
    assert.ok(states.has(key), `mức trần có khóa không còn trong danh sách quét: ${key}`);
    for (const [size, kinds] of Object.entries(bySize)) {
      assert.ok(sizes.has(size), `${key}: cỡ lạ ${size}`);
      for (const [kind, n] of Object.entries(kinds)) {
        assert.ok(KINDS[kind], `${key}: loại lạ ${kind}`);
        assert.ok(Number.isInteger(n) && n > 0, `${key} ${size} ${kind}: ${n}`);
      }
    }
  }
  for (const entry of baseline.boQua) assert.ok(states.has(entry.split("@")[0]), `boQua trỏ khóa lạ: ${entry}`);
});
