// Phần không cần trình duyệt của lệnh gõ thử trên bản thử (scripts/thu-ghi-staging.js): ba khóa, chọn ô, so tiền, câu lỗi, tham số.
// Phần gõ thật ở cong-no-web-handoff/preview/test-thu-ghi-staging-browser.js.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chonO, dauTien, diaChiBanThu, docThamSo, gonLoi, lyDoCho, xetLuot, DUONG_GHI } = require("./thu-ghi-staging.js");

const goc = "https://web.test:8446", FEE = "/api/v7/trips/fees/set";
const khoa = { goc, so: 5, banSao: true };
const ghi = (url, body = { customer_id: 5 }, method = "POST") => ({ method, url, body });

test("địa chỉ luôn là cổng bản thử, dù biến môi trường trỏ cổng nào", () => {
  for (const web of ["https://web.test:8443/", "https://web.test", "https://web.test:8446", "http://web.test:80/so-khach-v7-live.html"]) assert.equal(diaChiBanThu(web), goc);
});

test("lệnh ghi chỉ đi khi máy chủ là bản sao, đúng máy, đúng đường, đúng sổ", () => {
  assert.equal(xetLuot(ghi(goc + FEE), khoa), "di");
  assert.equal(xetLuot(ghi(goc + FEE), { ...khoa, banSao: false }), "la");
  assert.equal(xetLuot(ghi("https://web.test:8443" + FEE), khoa), "la");
  assert.equal(xetLuot(ghi(goc + FEE, { customer_id: 6 }), khoa), "la");
  assert.equal(xetLuot(ghi(goc + FEE, null), khoa), "la");
  assert.equal(xetLuot(ghi(goc + FEE, { customer_id: 5 }, "DELETE"), khoa), "la");
  for (const duong of ["/api/v7/trips/delete", "/api/v7/rows/delete", "/api/v7/books/vat", "/api/v7/fee-columns", FEE + "/x"]) assert.equal(xetLuot(ghi(goc + duong), khoa), "la", duong);
  assert.equal(DUONG_GHI.has("/api/v7/rows/delete"), false);
});

test("đọc trong bản thử thì đi; máy khác, nhịp đang xem và ghi câu báo thì bỏ im lặng", () => {
  assert.equal(xetLuot({ method: "GET", url: `${goc}/api/v7/ledger?customer=5` }, { ...khoa, banSao: false }), "di");
  assert.equal(xetLuot({ method: "GET", url: "https://web.test:8443/api/v7/ledger" }, khoa), "chan");
  assert.equal(xetLuot(ghi(`${goc}/api/v7/client-log`), khoa), "chan");
  assert.equal(xetLuot(ghi(`${goc}/api/v7/presence`), khoa), "chan");
});

test("bản thử đang bận thì chờ: có lượt deploy chưa xong, không hỏi được GitHub, hoặc quanh giờ làm mới DB", () => {
  const ranh = new Date("2026-12-23T18:00:00Z"), xong = ["completed", "completed"];   // 01:00 giờ VN
  assert.equal(lyDoCho(ranh, xong), null);
  for (const status of ["in_progress", "queued", "waiting", "pending"]) assert.match(lyDoCho(ranh, ["completed", status]), /Deploy hao/, status);
  assert.match(lyDoCho(ranh, null), /không hỏi được GitHub/);
  assert.equal(lyDoCho(new Date("2026-12-23T21:24:00Z"), xong), null);
  for (const gio of ["21:25", "21:30", "21:45"]) assert.match(lyDoCho(new Date(`2026-12-23T${gio}:00Z`), xong), /làm mới DB/, gio);
  assert.equal(lyDoCho(new Date("2026-12-23T21:46:00Z"), xong), null);
});

const trip = (id, more = {}) => ({ id, month: "2026-09-01", unit_price_vnd: "5000000", other_fee_vnd: null, amount_vnd: "5000000", is_missing_price: false, review_reason: null, fee_lines: [], ...more });
const so = (trips, more = {}) => ({ total_outstanding_vnd: "0", fee_columns: [{ fee_type_id: 4 }, { fee_type_id: 9, ocean: true }], months: [{ month: "2026-09-01", charges_vnd: "5000000", end_of_month_vnd: "5000000" }], trips, receipts: [], ...more });

test("chỉ chọn chuyến đã có giá, không chờ ai xem, và cột phí chuyến chưa có; bỏ cột Cước tàu; tháng mới nhất trước", () => {
  const out = chonO(so([trip(1), trip(2, { month: "2026-10-01" }), trip(3, { fee_lines: [{ fee_type_id: 4, amount_vnd: "1" }] }), trip(4, { is_missing_price: true, unit_price_vnd: null }),
    trip(5, { review_reason: "x" }), trip(6, { is_fee_only: true }), trip(7, { editable: false }), trip(8, { unit_price_vnd: "500" })]));
  assert.deepEqual(out, [{ trip: 2, month: "2026-10-01", loai: 4 }, { trip: 1, month: "2026-09-01", loai: 4 }]);
});

test("so tiền: thấy mọi thay đổi số tiền, không kể phiếu đã hủy hay cách phân bổ phiếu cũ", () => {
  const phieu = { pid: "P1", date: "2026-09-01", method: "x", amount_vnd: "10", reference: null, voided_by_event: null, allocations: [1] };
  const truoc = dauTien(so([trip(1)], { receipts: [phieu] }));
  assert.equal(dauTien(so([trip(1)], { receipts: [{ ...phieu, allocations: [2] }, { ...phieu, pid: "P2", voided_by_event: 7 }], version: 9 })), truoc);
  assert.notEqual(dauTien(so([trip(1)], { receipts: [] })), truoc);
  assert.notEqual(dauTien(so([trip(1, { fee_lines: [{ fee_type_id: 4, amount_vnd: "0" }] })], { receipts: [phieu] })), truoc);
  assert.notEqual(dauTien(so([trip(1)], { receipts: [phieu], total_outstanding_vnd: "1" })), truoc);
});

test("câu lỗi không mang địa chỉ, chữ trong nháy hay số dài", () => {
  assert.equal(gonLoi(Error(`mở ${goc}/a hỏng ở "Khách Bịa" số 12.345.678\ndòng hai 'x'`), goc), 'mở <bản thử>/a hỏng ở "…" số #');
});

test("tham số: việc lạ, mã sổ lạ, chữ thừa (kể cả một địa chỉ) thì từ chối", () => {
  const loi = (...argv) => docThamSo(argv).loi;
  assert.deepEqual(docThamSo([]), { opts: { viec: ["phi", "gia", "thu"], so: null, banSua: false }, loi: [] });
  assert.deepEqual(docThamSo(["--viec", "phi,gia", "--so", "149", "--ban-sua"]), { opts: { viec: ["phi", "gia"], so: 149, banSua: true }, loi: [] });
  assert.match(loi("--viec", "xoa")[0], /Không có việc "xoa"/);
  assert.match(loi("--viec", "")[0], /ít nhất một việc/);
  assert.match(loi("--so", "0")[0], /không phải số/);
  assert.match(loi("https://web.test:8443")[0], /Không hiểu/);
});
