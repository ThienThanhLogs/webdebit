"use strict";
// Test phần tải giấy bảo hiểm của kênh bot Zalo (giay.js, BAO-HIEM-ZALO-01 F4): luật tách booking, nhận tệp PDF, chuyển hướng, tin
// mới, đọc lại từ tin đã đọc, thử lại. Zalo và mạng giả; container, booking, tên file bịa (MAUU là mã chủ mẫu của repo).

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const core = require("./core");
const { GiayNhom, bookingPair, pdfOf, VISIT_MS, FIRST_MS, MAX_PAGES, MAX_TRIES } = require("./giay");
const { ZaloSession } = require("./zalo");

const NOW = Date.parse("2026-12-16T03:00:00Z");
const MINUTE = 60000;
const GROUPS = { bao_hiem: "9001", booking: "9002" };
const PDF = Buffer.from("%PDF-1.4 giấy giả");
const FILE_URL = "https://file-stal-1.dlfl.vn/giay?t=1";
const hash = (name, body) => crypto.createHash(name).update(body).digest("hex");

function message(group, msgId, ts, content, msgType = "webchat") {
  return { type: 1, threadId: group, data: { msgId, ts: String(ts), msgType, uidFrom: "1", idTo: group, content } };
}

function pdfMessage(msgId, ts, { title = "MAUU1000101.pdf", href = FILE_URL, body = PDF, params = {} } = {}) {
  return message(GROUPS.bao_hiem, msgId, ts, { title, href, params: JSON.stringify({ fileSize: String(body.length), checksum: hash("md5", body), ...params }) }, "share.file");
}

const text = (msgId, ts, content) => message(GROUPS.booking, msgId, ts, content);

// Máy chủ tệp giả: mỗi địa chỉ một câu trả lời, `{to}` là chuyển hướng, `{status}` là lỗi, Buffer là nội dung.
function files(table) {
  const calls = [];
  const impl = async (url, options) => {
    calls.push([url, options.redirect]);
    const answer = table[url];
    if (answer === undefined) throw new TypeError("fetch failed");
    const status = answer.to ? 302 : answer.status ?? 200;
    const headers = { location: answer.to };
    return { ok: status === 200, status, headers: { get: (name) => headers[name] ?? null }, body: (async function* body() { yield answer; })() };
  };
  return { impl, calls, table };
}

// getCloudMessage giả: tin của từng nhóm, mới trước, 2 tin mỗi trang; con trỏ là mã tin cuối trang trước.
function cloud(history, { size = 2, fail = null } = {}) {
  const calls = [];
  return { calls, history, fail, async getCloudMessage(group, lastMsgId, options) {
    calls.push([group, lastMsgId, options?.isOld]);
    if (this.fail) throw this.fail;
    const rows = (this.history[group] ?? []).toSorted((a, b) => b.data.ts - a.data.ts);
    const start = lastMsgId ? rows.findIndex((row) => row.data.msgId === lastMsgId) + 1 : 0;
    const groupMsgs = rows.slice(start, start + size);
    return { groupMsgs, lastMsgId: groupMsgs.at(-1)?.data.msgId ?? lastMsgId, hasMore: start + size < rows.length ? 1 : 0, isOld: start ? 1 : 0, isFiltered: 0 };
  } };
}

const folders = [];
test.after(() => folders.forEach((folder) => fs.rmSync(folder, { recursive: true, maxRetries: 3 })));

function setup(server = files({ [FILE_URL]: PDF })) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "zalo-giay-"));
  folders.push(root);
  const [stateDir, outDir] = ["state", "giay"].map((name) => path.join(root, name));
  fs.mkdirSync(stateDir);
  fs.mkdirSync(outDir);
  fs.writeFileSync(path.join(stateDir, "nhom-giay.json"), JSON.stringify(GROUPS));
  const it = { stateDir, outDir, notes: [], now: NOW, server };
  it.open = () => GiayNhom.open({ stateDir, outDir, note: (code) => it.notes.push(code), now: () => it.now, fetchImpl: server.impl, sleep: async () => {} });
  it.names = () => fs.readdirSync(outDir).sort();
  it.json = (name) => JSON.parse(fs.readFileSync(path.join(outDir, name), "utf8"));
  it.giay = it.open();
  return it;
}

test("cặp container–booking: cùng luật với insurance_native.booking_pair", () => {
  const cases = [
    ["Cont: MAUU1000101\nBooking: bk123456 lô giả", ["MAUU1000101", "BK123456"]],
    ["MAUU1000101 rồi lại MAUU1000101\r\nBooking: BK123456\r\n", ["MAUU1000101", "BK123456"]],
    ["MAUU1000101 MAUU1000102\nBooking: BK123456", null],
    ["\u{1F4E6} Booking : BK-12345678\nMAUU1000101", ["MAUU1000101", "12345678"]],
    ["Book: abc1234\nMAUU1000101", ["MAUU1000101", "ABC1234"]],
    ["MAUU1000101\nBook: BK333333\nBooking: BK444444", ["MAUU1000101", "BK444444"]],
    ["MAUU1000101\nBooking: BK111111\nBooking: BK222222", ["MAUU1000101", "BK111111"]],
    ["Booking:\nBK123456 MAUU1000101", null],
    ["Booking:\tBK123456\nMAUU1000101", ["MAUU1000101", "BK123456"]],
    ["Booking: BK12\nMAUU1000101", null],
    ["Số Booking: BK123456\nMAUU1000101", null],
    ["Booking: BK123456\nmauu1000101", null],
    ["Booking: BK123456\nXMAUU1000101", null],
    ["Booking: BK123456\nMAUU10001011", null],
    ["Booking: BK123456", null],
  ];
  for (const [content, pair] of cases) assert.deepEqual(bookingPair(content), pair, content);
});

test("tệp PDF: tên làm được tên file, lấy cỡ và mã kiểm; tin khác loại thì bỏ", () => {
  const data = (title, extra = {}) => ({ msgType: "share.file", content: { title, href: FILE_URL, params: "{}", ...extra } });
  assert.deepEqual(pdfOf(data(" MAUU1000101.PDF ", { params: JSON.stringify({ fileSize: "12", checksum: "a".repeat(32) }) })),
    { url: FILE_URL, name: "mauu1000101.pdf", size: 12, md5: "a".repeat(32) });
  assert.deepEqual(pdfOf(data("../../x\u0000\\y.pdf")), { url: FILE_URL, name: "....xy.pdf", size: null, md5: null });
  assert.ok(Buffer.byteLength(pdfOf(data(`${"ộ".repeat(300)}.pdf`)).name) < 200);
  assert.equal(pdfOf({ ...data("a.pdf"), content: JSON.stringify(data("a.pdf").content) }).name, "a.pdf"); // content dạng chuỗi JSON
  for (const other of [data("bang-ke.xlsx"), data(7), { msgType: "share.file", content: null }, { msgType: "share.file", content: "rác" },
    { msgType: "chat.photo", content: { title: "a.pdf" } }, { msgType: "webchat", content: "a.pdf" }]) assert.equal(pdfOf(other), null);
});

test("tải tệp: theo chuyển hướng trong các host tệp của Zalo, ra ngoài hay vòng mãi thì dừng", async () => {
  const hosts = /(^|\.)(dlfl\.vn|flchat\.vn)$/;
  const code = (server) => core.download(FILE_URL, { fetchImpl: server.impl, hosts }).then(() => "ok", (error) => error.code);
  const two = files({ [FILE_URL]: { to: "https://file-stal-1.flchat.vn/a" }, "https://file-stal-1.flchat.vn/a": { to: "/b" }, "https://file-stal-1.flchat.vn/b": PDF });
  assert.deepEqual(await core.download(FILE_URL, { fetchImpl: two.impl, hosts }), PDF);
  assert.deepEqual(two.calls.map(([, redirect]) => redirect), ["manual", "manual", "manual"]);
  for (const to of ["https://flchat.vn.evil.com/a", "http://file-stal-1.flchat.vn/a", "https://127.0.0.1/a"]) {
    const server = files({ [FILE_URL]: { to }, [to]: PDF });
    assert.equal(await code(server), "bad_redirect", to);
    assert.equal(server.calls.length, 1, to);
  }
  assert.equal(await code(files({ [FILE_URL]: { to: FILE_URL } })), "bad_redirect");
});

test("tin mới: PDF nhóm bảo hiểm và booking nhóm booking; nhóm khác, chat riêng và chữ tin không để lại gì", async () => {
  const it = setup();
  await it.giay.live(pdfMessage("1", NOW));
  await it.giay.live(pdfMessage("1", NOW)); // cùng tin: không tải lại
  await it.giay.live(text("2", NOW, "Booking: BK100001 lô giả\nMAUU1000101"));
  await it.giay.live(text("3", NOW, "Book: BK100002\nMAUU1000101"));
  await it.giay.live(text("4", NOW, "chào nhóm"));
  await it.giay.live({ ...pdfMessage("5", NOW), threadId: "9003" });
  await it.giay.live({ ...pdfMessage("6", NOW), type: 0 });
  await it.giay.live({ ...pdfMessage("7", NOW), threadId: GROUPS.booking });
  await it.giay.live(null);
  const pdf = `${hash("sha256", PDF).slice(0, 24)}-mauu1000101.pdf`;
  assert.deepEqual(it.names(), [pdf, "bookings.json", "status.json"].sort());
  assert.deepEqual(fs.readFileSync(path.join(it.outDir, pdf)), PDF);
  assert.equal(it.server.calls.length, 1);
  assert.deepEqual(it.json("bookings.json"), { pairs: { MAUU1000101: ["BK100001", "BK100002"] }, updated: new Date(NOW).toISOString() });
  assert.deepEqual(it.json("status.json"), { visit: null, waiting: 0 });
  for (const dir of [it.outDir, it.stateDir]) {
    for (const name of fs.readdirSync(dir)) assert.ok(!/lô giả|chào nhóm/.test(fs.readFileSync(path.join(dir, name), "utf8")), name);
  }
  if (process.platform !== "win32") {
    for (const name of it.names()) assert.equal(fs.statSync(path.join(it.outDir, name)).mode & 0o777, 0o640, name);
    assert.equal(fs.statSync(path.join(it.stateDir, "giay-state.json")).mode & 0o777, 0o600);
  }
});

test("đọc lại: lần đầu lùi 10 ngày, lần sau dừng ở tin đã đọc, không tải lại giấy đã có", async () => {
  const it = setup();
  const api = cloud({
    [GROUPS.bao_hiem]: [pdfMessage("11", NOW - 5 * MINUTE), pdfMessage("10", NOW - FIRST_MS - MINUTE, { title: "cu.pdf", href: "https://file-stal-1.dlfl.vn/cu" })],
    [GROUPS.booking]: [1, 2, 3, 4, 5].map((n) => text(`2${n}`, NOW - n * MINUTE, `Booking: BK10000${n}\nMAUU100010${n}`)),
  });
  assert.equal(it.giay.due(), true);
  await it.giay.visit(api);
  assert.equal(it.giay.due(), false);
  assert.equal(Object.keys(it.json("bookings.json").pairs).length, 5);
  assert.deepEqual(it.json("status.json"), { visit: { at: new Date(NOW).toISOString(), messages: 6, gap: false, error: "" }, waiting: 1 });
  assert.deepEqual(api.calls.filter(([group]) => group === GROUPS.booking), [["9002", undefined, undefined], ["9002", "22", 0], ["9002", "24", 1]]);
  it.now += VISIT_MS;
  assert.equal(it.giay.due(), true);
  api.calls.length = 0;
  api.history[GROUPS.booking].push(text("30", it.now - MINUTE, "Booking: BK100009\nMAUU1000109"));
  const restarted = it.open(); // kênh khởi động lại: nhớ tin đã đọc
  await restarted.visit(api);
  assert.equal(api.calls.length, 2); // mỗi nhóm một trang
  assert.deepEqual(it.json("bookings.json").pairs.MAUU1000109, ["BK100009"]);
  assert.equal(it.json("status.json").visit.messages, 1);
  assert.equal(it.server.calls.filter(([url]) => url === FILE_URL).length, 1);
});

test("đọc lại không tới tin đã đọc thì báo gap; Zalo lỗi thì giữ mốc cũ để lần sau đọc bù", async () => {
  const it = setup();
  const api = cloud({ [GROUPS.booking]: [text("1", NOW - MINUTE, "x")] });
  await it.giay.visit(api);
  assert.equal(it.json("status.json").visit.gap, false); // lần đầu, nhóm chưa có tin cũ hơn: không phải sót
  it.now += VISIT_MS;
  api.fail = new Error("mất mạng");
  api.history[GROUPS.booking].push(text("2", it.now - MINUTE, "Booking: BK100002\nMAUU1000102"));
  await it.giay.visit(api);
  assert.deepEqual(it.json("status.json").visit, { at: new Date(it.now).toISOString(), messages: 0, gap: false, error: "zalo_error" });
  it.now += VISIT_MS;
  api.fail = null;
  await it.giay.visit(api);
  assert.deepEqual(it.json("bookings.json").pairs, { MAUU1000102: ["BK100002"] });
  it.now += VISIT_MS;
  api.history[GROUPS.booking] = Array.from({ length: 3 * MAX_PAGES }, (_, n) => text(`9${n}`, it.now - n - 1, "x"));
  await it.giay.visit(api);
  assert.equal(it.json("status.json").visit.gap, true);
  it.now += VISIT_MS;
  await it.giay.visit(api);
  assert.equal(it.json("status.json").visit.gap, false);
});

test("đọc lại: máy chủ báo hết tin cũ (-69) giữa chừng thì lần đầu coi như xong", async () => {
  const it = setup();
  const pages = [{ groupMsgs: [text("1", NOW - MINUTE, "x")], lastMsgId: "1", hasMore: 1, isOld: 1 }];
  const api = { getCloudMessage: async () => pages.shift() ?? Promise.reject(Object.assign(new Error("stop"), { code: -69 })) };
  await it.giay.readBack(api, "booking").then((result) => assert.deepEqual(result, { messages: 1, gap: false }));
  // Mã này ở ngay trang đầu thì là lỗi: chưa đọc được gì.
  await assert.rejects(it.giay.readBack(api, "booking"), { code: "zalo_error" });
});

test("giấy chưa tải được: đếm vào status, mỗi lần đọc lại thử thêm, quá hạn thì thôi", async () => {
  const bad = files({ [FILE_URL]: { status: 404 }, "https://file-stal-1.dlfl.vn/sai": Buffer.from("%PDF-khác"), "https://file-stal-1.dlfl.vn/html": Buffer.from("<html>") });
  const it = setup(bad);
  await it.giay.live(pdfMessage("1", NOW));
  await it.giay.live(pdfMessage("2", NOW, { href: "https://file-stal-1.dlfl.vn/sai" }));
  await it.giay.live(pdfMessage("3", NOW, { href: "https://file-stal-1.dlfl.vn/html", body: Buffer.from("<html>") }));
  await it.giay.live(pdfMessage("4", NOW, { href: "https://vi-du.example/a.pdf" }));
  assert.equal(it.json("status.json").waiting, 4);
  assert.deepEqual([...new Set(it.notes)].sort(), ["giay_bad_url", "giay_http_error", "giay_not_pdf", "giay_wrong_bytes"]);
  assert.deepEqual(it.names(), ["status.json"]);
  bad.table[FILE_URL] = PDF;
  it.giay = it.open(); // khởi động lại vẫn nhớ giấy còn thiếu
  await it.giay.visit(cloud({}));
  assert.equal(it.json("status.json").waiting, 3);
  assert.equal(it.names().length, 2);
  for (const item of Object.values(it.giay.state.waiting)) item.tries = MAX_TRIES - 1;
  await it.giay.fetchWaiting();
  assert.equal(it.json("status.json").waiting, 0);
});

test("chưa khai thư mục, thiếu hay sai file nhóm thì tắt, kênh vẫn chạy", () => {
  const it = setup();
  assert.equal(GiayNhom.open({ outDir: undefined, stateDir: it.stateDir, note: () => assert.fail("không ghi gì") }), null);
  for (const body of [null, "{", "{}", JSON.stringify({ bao_hiem: "9001", booking: 9002 }), JSON.stringify({ bao_hiem: "9001", booking: "9001" })]) {
    fs.rmSync(path.join(it.stateDir, "nhom-giay.json"), { force: true });
    if (body) fs.writeFileSync(path.join(it.stateDir, "nhom-giay.json"), body);
    it.notes.length = 0;
    assert.equal(it.open(), null, body);
    assert.deepEqual(it.notes, ["giay_off"], body);
  }
});

test("phiên Zalo đưa mọi tin thô cho phần giấy, kể cả tin kênh bỏ khi chuyển lên bộ não", () => {
  const listener = Object.assign(new EventEmitter(), { start() {} });
  const session = new ZaloSession({ zca: {}, stateDir: os.tmpdir(), setTimer: () => 1, clearTimer: () => {} });
  const seen = [];
  session.on("raw", (raw) => seen.push(raw.data.msgId));
  session.attach({ getOwnId: () => 999, listener });
  listener.emit("message", pdfMessage("1", NOW));
  listener.emit("message", text("2", NOW, "   "));
  assert.deepEqual(seen, ["1", "2"]);
});
