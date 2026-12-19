// Phần không cần trình duyệt của lệnh soi web thật (scripts/soi-web-that.js): không lộ chữ, chỉ đọc, so với bản thử, tham số.
// Phần mở trang và chụp ở cong-no-web-handoff/preview/test-soi-web-that-browser.js.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const { tenPhanTu, giuNguyen, lyDoChan, chiWebThat, docThamSo } = require("./soi-web-that.js");

test("tên phần tử bỏ hết chữ trên màn, kể cả khi chữ đó có dấu nháy hay ngoặc", () => {
  assert.equal(tenPhanTu('h3.ten.cao "Khách "Mẫu" [A]"'), "h3.ten.cao");
  assert.equal(tenPhanTu('button.x[aria-label="Sửa [Khách Mẫu]"]'), "button.x");
  assert.equal(tenPhanTu("tr#row-1234567"), "tr#row-#");
});

test("chữ giữ nguyên trong ảnh chỉ là nhãn có sẵn trong mã nguồn và không có chữ số", () => {
  assert.equal(giuNguyen("Tài khoản nhận tiền"), true);
  assert.equal(giuNguyen("Khách Mẫu Không Có Trong Mã Nguồn"), false);
  assert.equal(giuNguyen("Dòng 3 trên Sheet"), false);
});

test("chỉ lệnh GET tới đúng máy chủ của web được đi; presence bị chặn", () => {
  const goc = "https://web.test";
  assert.equal(lyDoChan("GET", "https://web.test/api/v7/customers", goc), null);
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) assert.ok(lyDoChan(method, "https://web.test/api/v7/customers", goc), method);
  assert.ok(lyDoChan("GET", "https://web.test/api/v7/presence?page=x", goc));
  assert.ok(lyDoChan("GET", "https://web.test.example.com/", goc));
});

test("chỉ nêu chỗ bản thử không có, và trang thật dài gấp đôi bản thử trở lên", () => {
  const gia = { cao: 4000, man: 560, muc: { "lech-mep | a": { n: 1, max: 2 } } };
  const that = { cao: 23900, man: 560, muc: { "lech-mep | a": { n: 3, max: 2 }, "ten-rot-dong | h3": { n: 26, max: 6 } } };
  assert.deepEqual(chiWebThat(that, gia), ["tiêu đề rớt từ 3 dòng: h3 ×26 (tới 6)", "trang dài 43 màn hình, bản thử chỉ 7: dữ liệu giả ngắn hơn thật"]);
  assert.deepEqual(chiWebThat({ ...that, cao: 4100, muc: gia.muc }, gia), []);
});

test("tham số: trang lạ, mã sổ lạ, kết quả đặt trong repo thì từ chối", () => {
  const loi = (...argv) => docThamSo(argv).loi;
  assert.deepEqual(loi("--trang", "thong-tin-cty,bang-thu.html", "--so", "149,het", "--anh", path.join(os.tmpdir(), "soi")), []);
  assert.match(loi("--trang", "khong-co")[0], /Không có trang "khong-co"/);
  assert.match(loi("--so", "abc")[0], /Mã sổ "abc"/);
  assert.match(loi("--anh", path.join(__dirname, "anh"))[0], /ngoài repo/);
  assert.match(loi("--json")[0], /cần một đường dẫn/);
});
