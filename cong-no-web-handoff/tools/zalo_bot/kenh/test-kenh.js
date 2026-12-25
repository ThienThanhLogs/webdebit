"use strict";
// Test tiến trình kênh bot Zalo (ZALO-BOT-01): phần thuần, phiên zca-js với module zca-js giả, cầu nối socket giả, bước tự kiểm
// chặn mạng. Không cần zca-js thật, mạng hay Zalo.

const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const core = require("./core");
const { ZaloSession } = require("./zalo");
const { Bridge, sandboxed, dueForRefresh } = require("./kenh");

const TS = 1795316400000; // 22/11/2026 10:00 giờ VN

function userMessage(overrides = {}, data = {}) {
  return { type: 0, threadId: "1111", isSelf: false, ...overrides,
    data: { msgId: "5001", cliMsgId: "1", msgType: "webchat", uidFrom: "1111", ts: String(TS), content: "khách A còn nợ bao nhiêu", ...data } };
}

test("tin chữ chat riêng thành dòng message; mã số lớn đổi sang chuỗi", () => {
  assert.deepEqual(core.normalize(userMessage({ threadId: 1111 }, { msgId: 7123456789012345678n, uidFrom: 1111 })).line, {
    v: 1, type: "message", msg_id: "7123456789012345678", thread_id: "1111", from_id: "1111", ts: TS, kind: "text", text: "khách A còn nợ bao nhiêu",
  });
  const photo = core.normalize(userMessage({}, { msgType: "chat.photo", content: { href: "x" } })).line;
  assert.equal(photo.kind, "image");
  assert.equal(photo.text, null);
  assert.equal(core.normalize(userMessage({}, { msgType: "chat.voice", content: {} })).line.kind, "other");
});

test("tên Zalo người gửi đi kèm dòng message nếu có (trang Bot Zalo): bỏ khoảng trắng, cắt 100 ký tự", () => {
  assert.equal(core.normalize(userMessage({}, { dName: "  Chủ  " })).line.from_name, "Chủ");
  assert.equal(core.normalize(userMessage({}, { dName: "x".repeat(300) })).line.from_name.length, core.MAX_NAME);
  assert.equal("from_name" in core.normalize(userMessage({}, { dName: "   " })).line, false);
  assert.equal("from_name" in core.normalize(userMessage({}, { dName: 5 })).line, false);
});

test("tin nhóm đi lên kèm thread_type group: thread là mã nhóm, from là người nhắn; bộ não lọc nhóm", () => {
  assert.deepEqual(core.normalize(userMessage({ type: 1, threadId: "group-1" }, { uidFrom: "3333" })).line, {
    v: 1, type: "message", msg_id: "5001", thread_id: "group-1", from_id: "3333", ts: TS, kind: "text", text: "khách A còn nợ bao nhiêu",
    thread_type: "group",
  });
  assert.deepEqual(core.normalize(userMessage({ type: 1, threadId: "group-1", isSelf: true })), { drop: "self" });
  assert.deepEqual(core.normalize(userMessage({ type: 1, threadId: "có dấu" })), { drop: "bad_id" });
  assert.deepEqual(core.normalize(userMessage({ type: 1, threadId: "group-1" }, { content: " " })), { drop: "empty" });
});

test("tin của chính nick phụ, loại thread lạ, thread khác người gửi và tin rỗng bị bỏ", () => {
  assert.deepEqual(core.normalize(userMessage({ isSelf: true })), { drop: "self" });
  assert.deepEqual(core.normalize(userMessage({ type: 2 })), { drop: "thread_type" });
  assert.deepEqual(core.normalize(userMessage({ threadId: "2222" })), { drop: "not_private" });
  assert.deepEqual(core.normalize(userMessage({}, { content: "   " })), { drop: "empty" });
  assert.deepEqual(core.normalize(userMessage({}, { msgId: "có dấu" })), { drop: "bad_id" });
  assert.deepEqual(core.normalize(userMessage({}, { ts: "không phải số" })), { drop: "bad_ts" });
  assert.deepEqual(core.normalize(null), { drop: "shape" });
});

test("lệnh từ bộ não: chỉ gửi tin và báo đang gõ, sai khuôn thì bỏ", () => {
  const send = { v: 1, type: "send", ref: "a-1", thread_id: "1111", text: "Chào", quote_msg_id: "5001" };
  assert.deepEqual(core.parseCommand(JSON.stringify(send)).command,
    { type: "send", ref: "a-1", threadId: "1111", text: "Chào", quoteMsgId: "5001", group: false });
  assert.deepEqual(core.parseCommand(JSON.stringify({ v: 1, type: "typing", thread_id: "1111" })).command, { type: "typing", threadId: "1111", group: false });
  assert.equal(core.parseCommand(JSON.stringify({ ...send, thread_type: "group" })).command.group, true);
  assert.equal(core.parseCommand(JSON.stringify({ v: 1, type: "typing", thread_id: "g-1", thread_type: "group" })).command.group, true);
  assert.equal(core.parseCommand(JSON.stringify({ ...send, thread_type: "user" })).command.group, false);
  assert.equal(core.parseCommand(JSON.stringify({ ...send, thread_type: "kenh" })).drop, "bad_thread_type");
  assert.deepEqual(core.parseCommand(JSON.stringify({ v: 1, type: "group_name", thread_id: "7777" })).command, { type: "group_name", threadId: "7777" });
  assert.equal(core.parseCommand(JSON.stringify({ v: 1, type: "group_name", thread_id: "../x" })).drop, "bad_thread_id");
  assert.equal(core.parseCommand("rác").drop, "bad_json");
  assert.equal(core.parseCommand(JSON.stringify({ ...send, v: 2 })).drop, "bad_version");
  assert.equal(core.parseCommand(JSON.stringify({ ...send, type: "delete" })).drop, "bad_type");
  assert.equal(core.parseCommand(JSON.stringify({ ...send, text: "x".repeat(2001) })).drop, "bad_text");
  assert.equal(core.parseCommand(JSON.stringify({ ...send, thread_id: "../etc" })).drop, "bad_thread_id");
  assert.equal(core.parseCommand(JSON.stringify({ ...send, quote_msg_id: 5 })).drop, "bad_quote");
});

test("tách dòng socket qua nhiều mảnh, bỏ dòng quá dài", () => {
  const buffer = new core.LineBuffer(10);
  assert.deepEqual(buffer.push('{"a":'), []);
  assert.deepEqual(buffer.push('1}\n{"b":2}\n'), ['{"a":1}', '{"b":2}']);
  assert.deepEqual(buffer.push("x".repeat(15)), []);
  assert.deepEqual(buffer.push("yyy\nok\n"), ["ok"]);
  assert.equal(buffer.dropped, 1);
});

test("nhịp nối lại 5 giây gấp đôi tới 5 phút; đặt lại khi nối được", () => {
  const backoff = new core.Backoff({ random: () => 0.5 });
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map(() => backoff.next()), [5000, 10000, 20000, 40000, 80000, 160000, 300000, 300000]);
  backoff.reset();
  assert.equal(backoff.next(), 5000);
});

test("bị đá: mã 3000/3003 ngay, hoặc 3 lần đóng sớm trong 10 phút", () => {
  const judge = new core.CloseJudge();
  assert.equal(judge.judge(3000, 999999, 0), "kicked");
  assert.equal(judge.judge(1006, 120000, 0), "retry");
  assert.equal(judge.judge(1000, 5000, 1000), "retry");
  assert.equal(judge.judge(1000, 5000, 2000), "retry");
  assert.equal(judge.judge(1000, 5000, 3000), "kicked");
  const late = new core.CloseJudge();
  late.judge(1000, 5000, 0);
  late.judge(1000, 5000, 1000);
  assert.equal(late.judge(1000, 5000, 700000), "retry"); // hai lần trước đã quá 10 phút
});

test("nhớ tin gần đây để trích, bỏ tin cũ nhất khi đầy; giờ Việt Nam", () => {
  const recent = new core.Recent(2);
  recent.add("a", 1);
  recent.add("b", 2);
  recent.add("c", 3);
  assert.deepEqual([recent.get("a"), recent.get("b"), recent.get("c"), recent.get(null)], [null, 2, 3, null]);
  assert.deepEqual(core.vnClock(Date.UTC(2026, 10, 21, 21, 30)), { day: "2026-11-22", hour: 4, minute: 30 });
  assert.equal(dueForRefresh("2026-11-21", Date.UTC(2026, 10, 21, 21, 29)), null);
  assert.equal(dueForRefresh("2026-11-21", Date.UTC(2026, 10, 21, 21, 30)), "2026-11-22");
  assert.equal(dueForRefresh("2026-11-22", Date.UTC(2026, 10, 22, 3, 0)), null);
});

// zca-js giả: đủ phần kênh dùng (Zalo.login, Zalo.loginQR, listener, sendMessage, sendTypingEvent, getContext, getOwnId).
function fakeZca({ loginFails = 0, qr = null } = {}) {
  const made = { options: [], apis: [], logins: 0 };
  class Listener extends EventEmitter {
    constructor() {
      super();
      this.started = 0;
      this.stopped = 0;
    }
    start() { this.started += 1; }
    stop() { this.stopped += 1; }
  }
  class Api {
    constructor() {
      this.listener = new Listener();
      this.sent = [];
      this.typed = [];
      made.apis.push(this);
    }
    getOwnId() { return 999; }
    getContext() {
      return { imei: "imei-1", userAgent: "UA", language: "vi", cookie: { toJSON: () => ({ version: "x", cookies: [{ key: "k", value: "v" }] }) } };
    }
    async sendMessage(content, threadId, type) { this.sent.push({ content, threadId, type }); return { message: { msgId: 1 } }; }
    async sendTypingEvent(threadId, type) { this.typed.push({ threadId, type }); return { status: 0 }; }
    async getGroupInfo(groupId) {
      const ids = Array.isArray(groupId) ? groupId : [groupId];
      this.infoCalls = (this.infoCalls ?? 0) + 1;
      if (ids.includes("hong")) throw new Error("zalo");
      const known = { g: { name: " Test ", totalMember: 3 }, g2: { name: "Nhóm hai", totalMember: -1 } };
      return { gridInfoMap: Object.fromEntries(ids.filter((id) => known[id]).map((id) => [id, known[id]])) };
    }
    async getAllGroups() {
      if (this.allGroups === "hong") throw new Error("zalo");
      return { version: "1", gridVerMap: this.allGroups ?? { g: "1", g2: "1", "../x": "1", g3: "1" } };
    }
  }
  class Zalo {
    constructor(options) { made.options.push(options); }
    async login(credentials) {
      made.logins += 1;
      made.lastCredentials = credentials;
      if (made.logins <= loginFails) throw new Error("login");
      return new Api();
    }
    async loginQR(options, callback) { return qr(callback, () => new Api()); }
  }
  const zca = { Zalo, ThreadType: { User: 0, Group: 1 }, LoginQRCallbackEventType: { QRCodeGenerated: 0, QRCodeExpired: 1, QRCodeScanned: 2, QRCodeDeclined: 3, GotLoginInfo: 4 } };
  return { zca, made };
}

const folders = [];
test.after(() => folders.forEach((folder) => fs.rmSync(folder, { recursive: true, maxRetries: 3 })));

function stateFolder() {
  folders.push(fs.mkdtempSync(path.join(os.tmpdir(), "zalo-kenh-")));
  return folders.at(-1);
}

function harness(options = {}, { credentials = true } = {}) {
  const stateDir = stateFolder();
  if (credentials) fs.writeFileSync(path.join(stateDir, "credentials.json"), JSON.stringify({ imei: "i", cookie: [], userAgent: "UA" }));
  const { zca, made } = fakeZca(options);
  const timers = [];
  let clock = TS;
  const session = new ZaloSession({ zca, stateDir, now: () => clock, random: () => 0.5,
    setTimer: (fn, delay) => { timers.push({ fn, delay }); return timers.length; }, clearTimer: () => {} });
  const states = [];
  const lines = [];
  session.on("state", (state, code) => states.push(code ? `${state}:${code}` : state));
  session.on("message", (line) => lines.push(line));
  return { session, made, timers, states, lines, stateDir, advance: (ms) => { clock += ms; } };
}

test("không có file đăng nhập thì báo cần quét QR, không gọi Zalo", async () => {
  const h = harness({}, { credentials: false });
  await h.session.start();
  assert.deepEqual(h.states, ["login_required:no_credentials"]);
  assert.equal(h.made.logins, 0);
});

test("đăng nhập bằng file, tắt checkUpdate và logging, nhận tin, trả lời có trích đúng ThreadType User/Group", async () => {
  const h = harness();
  await h.session.start();
  assert.deepEqual(h.made.options[0], { selfListen: false, checkUpdate: false, logging: false });
  const api = h.made.apis[0];
  assert.equal(api.listener.started, 1);
  assert.ok(api.listener.listenerCount("error") > 0, "thiếu handler error thì Node chết");
  api.listener.emit("connected");
  assert.equal(h.session.state, "online");
  api.listener.emit("message", userMessage());
  api.listener.emit("message", userMessage({ type: 1, threadId: "g" }, { msgId: "6001" }));
  assert.equal(h.lines.length, 2);
  assert.equal(h.lines[1].thread_type, "group");
  assert.deepEqual(await h.session.send("1111", "Chào", "5001"), { ok: true, code: null, msgId: "1" });   // 0.5.0: mã tin bot gửi
  assert.equal(api.sent[0].type, 0);
  assert.equal(api.sent[0].content.quote.msgId, "5001");
  await h.session.send("1111", "Không trích", null);
  assert.equal(api.sent[1].content.quote, undefined);
  await h.session.typing("1111");
  assert.deepEqual(api.typed, [{ threadId: "1111", type: 0 }]);
  assert.deepEqual(await h.session.send("g", "Trong nhóm", "6001", true), { ok: true, code: null, msgId: "1" });
  api.sendMessage = async () => ({ message: null, attachment: [] });   // zca-js không trả mã: không có msgId
  assert.deepEqual(await h.session.send("g", "Không mã", null, true), { ok: true, code: null });
  assert.equal(api.sent[2].type, 1);
  assert.equal(api.sent[2].content.quote.msgId, "6001");
  await h.session.typing("g", true);
  assert.deepEqual(api.typed[1], { threadId: "g", type: 1 });
});

test("tên nhóm cho trang Bot Zalo: lấy từ getGroupInfo; không có, lỗi hay chưa online thì null", async () => {
  const h = harness();
  assert.equal(await h.session.groupName("g"), null);   // chưa đăng nhập
  await h.session.start();
  h.made.apis[0].listener.emit("connected");
  assert.equal(await h.session.groupName("g"), "Test");
  assert.equal(await h.session.groupName("khac"), null);
  assert.equal(await h.session.groupName("hong"), null);
  assert.equal(h.session.state, "online");
});

test("danh sách nhóm cho trang Bot Zalo: mã hợp lệ, tên và số thành viên theo lô; lỗi hay chưa online thì null", async () => {
  const h = harness();
  assert.equal(await h.session.listGroups(), null);   // chưa đăng nhập
  await h.session.start();
  h.made.apis[0].listener.emit("connected");
  const api = h.made.apis[0];
  assert.deepEqual(await h.session.listGroups(), [
    { thread_id: "g", name: "Test", members: 3 },
    { thread_id: "g2", name: "Nhóm hai", members: null },   // số thành viên âm: không tin
    { thread_id: "g3", name: null, members: null },          // Zalo không trả thông tin: vẫn liệt kê, không tên
  ]);
  api.allGroups = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`n${i}`, "1"]));
  api.infoCalls = 0;
  assert.equal((await h.session.listGroups()).length, 120);
  assert.equal(api.infoCalls, 3);                         // lô 50 nhóm mỗi lần
  api.allGroups = "hong";
  assert.equal(await h.session.listGroups(), null);
  api.allGroups = { g: "1", hong: "1" };
  assert.equal(await h.session.listGroups(), null);
  assert.equal(h.session.state, "online");
});

test("dòng groups: mỗi dòng tối đa 20 nhóm, dòng cuối có last; lấy lỗi thì một dòng ok false; lệnh list_groups không cần thread_id", () => {
  assert.deepEqual(core.parseCommand(JSON.stringify({ v: 1, type: "list_groups" })).command, { type: "list_groups" });
  assert.deepEqual(core.groupPages(null), [{ type: "groups", ok: false, groups: [], last: true }]);
  assert.deepEqual(core.groupPages([]), [{ type: "groups", ok: true, groups: [], last: true }]);
  const many = Array.from({ length: 45 }, (_, i) => ({ thread_id: `n${i}`, name: "x".repeat(core.MAX_NAME), members: 9 }));
  const pages = core.groupPages(many);
  assert.deepEqual(pages.map((page) => [page.groups.length, page.last]), [[20, false], [20, false], [5, true]]);
  const widest = many.slice(0, 20).map((item) => ({ ...item, name: "Ệ".repeat(core.MAX_NAME), thread_id: "9".repeat(64) }));
  assert.ok(Buffer.byteLength(core.encode(core.groupPages(widest)[0])) < core.MAX_LINE);
});

test("rớt mạng thì đăng nhập lại bằng API mới theo nhịp chờ; bị đá thì dừng tự nối", async () => {
  const h = harness();
  await h.session.start();
  h.made.apis[0].listener.emit("connected");
  h.advance(120000);
  h.made.apis[0].listener.emit("closed", 1006);
  assert.equal(h.session.state, "offline");
  assert.equal(h.timers.at(-1).delay, 5000);
  await h.timers.at(-1).fn();
  assert.equal(h.made.apis.length, 2);
  h.made.apis[0].listener.emit("closed", 1006); // API cũ báo muộn: bỏ qua
  assert.equal(h.timers.length, 1);
  h.made.apis[1].listener.emit("connected");
  h.made.apis[1].listener.emit("closed", 3000);
  assert.deepEqual([h.session.state, h.session.code], ["kicked", "duplicate_connection"]);
  assert.equal(h.timers.length, 1);
  assert.deepEqual(await h.session.send("1111", "x"), { ok: false, code: "not_online" });
});

test("đăng nhập bằng file lỗi 3 lần liền thì báo cần quét QR", async () => {
  const h = harness({ loginFails: 5 });
  await h.session.start();
  await h.timers[0].fn();
  await h.timers[1].fn();
  assert.deepEqual([h.session.state, h.session.code], ["login_required", "login_failed"]);
  assert.equal(h.made.logins, 3);
});

test("quét QR: ghi ảnh 0600, mã hết hạn thì xin mã mới tối đa 3 lần, quét xong lưu file đăng nhập rồi nghe tin", async () => {
  const seen = [];
  const h = harness({ qr: async (callback, makeApi) => {
    const actions = { retry: () => seen.push("retry"), abort: () => seen.push("abort") };
    callback({ type: 0, data: { image: Buffer.from("PNG1").toString("base64") }, actions });
    seen.push(fs.readFileSync(path.join(h.stateDir, "qr.png"), "utf8"));
    callback({ type: 1, data: null, actions });
    callback({ type: 0, data: { image: Buffer.from("PNG2").toString("base64") }, actions });
    callback({ type: 0, data: { image: Buffer.from("PNG3").toString("base64") }, actions });
    callback({ type: 1, data: null, actions });
    return makeApi();
  } }, { credentials: false });
  assert.equal(await h.session.loginQR(), true);
  assert.deepEqual(seen, ["PNG1", "retry", "abort"]);
  assert.equal(fs.existsSync(path.join(h.stateDir, "qr.png")), false);
  const saved = JSON.parse(fs.readFileSync(path.join(h.stateDir, "credentials.json"), "utf8"));
  assert.deepEqual(saved, { imei: "imei-1", cookie: [{ key: "k", value: "v" }], userAgent: "UA", language: "vi" });
  if (process.platform !== "win32") assert.equal(fs.statSync(path.join(h.stateDir, "credentials.json")).mode & 0o777, 0o600);
  assert.equal(h.made.apis.at(-1).listener.started, 1);
  assert.deepEqual(h.states.slice(0, 2), ["login_pending", "connecting:qr_scanned"]);
});

test("quét QR bị hủy hay hết mã thì báo cần quét lại và xóa ảnh QR", async () => {
  const h = harness({ qr: async (callback) => {
    callback({ type: 0, data: { image: "UE5H" }, actions: { retry() {}, abort() {} } });
    throw new Error("aborted");
  } }, { credentials: false });
  assert.equal(await h.session.loginQR(), false);
  assert.deepEqual([h.session.state, h.session.code], ["login_required", "qr_not_scanned"]);
  assert.equal(fs.existsSync(path.join(h.stateDir, "qr.png")), false);
});

test("đăng nhập lại mỗi ngày: đóng listener cũ, nghỉ 5 giây rồi đăng nhập; dừng thì không tự nối", async () => {
  const h = harness();
  await h.session.start();
  h.made.apis[0].listener.emit("connected");
  assert.equal(h.session.refresh(), true);
  assert.equal(h.made.apis[0].listener.stopped, 1);
  assert.equal(h.timers.at(-1).delay, 5000);
  await h.timers.at(-1).fn();
  assert.equal(h.made.apis.length, 2);
  assert.equal(h.session.refresh(), false); // chưa nối xong: không đăng nhập chồng
  h.session.stop();
  assert.equal(h.made.apis[1].listener.stopped, 1);
  h.made.apis[1].listener.emit("closed", 1006);
  assert.equal(h.timers.length, 1);
});

// 22/11/2026 giờ VN: TS là 10:00.
const at = (hour, minute = 0, day = 22) => Date.UTC(2026, 10, day, hour - 7, minute);

test("đứng tin: quá 90 phút của ngày làm việc 7-20 giờ VN; đêm, sáng sớm và tối vắng tin không tính", () => {
  const idle = core.idleTooLong;
  assert.deepEqual([idle(at(10), at(11, 30)), idle(at(10), at(11, 31))], [false, true]);
  assert.deepEqual([idle(at(22, 0, 21), at(6, 59)), idle(at(22, 0, 21), at(8, 30)), idle(at(22, 0, 21), at(8, 31))], [false, false, true]);
  assert.deepEqual([idle(at(18, 30), at(23)), idle(at(18, 29), at(23))], [false, true]); // sau 20:00 không cộng thêm
  assert.equal(idle(at(21), at(23)), false);
});

test("đứng tin thì tự đăng nhập lại đúng một lần; tới khi có tin thì online kèm no_messages, có tin là hết", async () => {
  const h = harness();
  await h.session.start();
  h.made.apis[0].listener.emit("connected");
  h.advance(80 * 60000);
  h.made.apis[0].listener.emit("message", userMessage({ isSelf: true })); // tin kênh bỏ vẫn là tin: đếm lại từ đây
  h.advance(90 * 60000);
  assert.equal(h.session.checkIdle(), false);
  h.advance(60000);
  assert.equal(h.session.checkIdle(), true);
  assert.equal(h.made.apis[0].listener.stopped, 1);
  assert.equal(h.timers.at(-1).delay, 5000);
  assert.equal(h.session.checkIdle(), false); // đang nối: không đăng nhập chồng
  await h.timers.at(-1).fn();
  h.made.apis[1].listener.emit("connected");
  assert.deepEqual([h.session.state, h.session.code], ["online", "no_messages"]);
  h.advance(100 * 60000);
  assert.equal(h.session.checkIdle(), false); // đã thử một lần, chưa có tin: không đăng nhập dồn dập
  h.made.apis[1].listener.emit("closed", 1006); // rớt mạng giữa lúc đứng tin: nối lại vẫn giữ mã
  await h.timers.at(-1).fn();
  h.made.apis[2].listener.emit("connected");
  assert.deepEqual([h.session.state, h.session.code], ["online", "no_messages"]);
  h.made.apis[2].listener.emit("message", userMessage());
  assert.deepEqual([h.session.state, h.session.code, h.lines.length], ["online", null, 1]);
  h.advance(91 * 60000);
  assert.equal(h.session.checkIdle(), true); // lượt đứng tin sau được thử lại
  assert.deepEqual(h.states, ["online", "connecting:idle_refresh", "connecting", "online:no_messages", "offline:abnormal_closure", "connecting",
    "online:no_messages", "online", "connecting:idle_refresh"]);
});

test("đứng tin: chưa online thì không đụng tới phiên; lượt đăng nhập hằng ngày bắt đầu đếm lại", async () => {
  const h = harness();
  await h.session.start();
  h.advance(5 * 3600000);
  assert.equal(h.session.checkIdle(), false); // đang nối
  assert.equal(h.session.idleRefreshed, false);
  h.made.apis[0].listener.emit("connected");
  h.advance(91 * 60000);
  assert.equal(h.session.checkIdle(), true);
  await h.timers.at(-1).fn();
  h.made.apis[1].listener.emit("connected");
  assert.equal(h.session.refresh(), true);
  await h.timers.at(-1).fn();
  h.made.apis[2].listener.emit("connected");
  assert.deepEqual([h.session.state, h.session.code], ["online", null]);
  h.made.apis[2].listener.emit("closed", 3003);
  h.advance(24 * 3600000);
  assert.equal(h.session.checkIdle(), false); // bị đá: chờ người, không tự giành phiên
  assert.equal(h.session.state, "kicked");
});

test("yêu cầu quét QR: đang nhận tin thì bỏ qua; đứng tin sau khi đã tự đăng nhập lại thì cho quét, quét xong mã cũ hết", async () => {
  const h = harness({ qr: async (_callback, makeApi) => makeApi() });
  await h.session.start();
  assert.equal(h.session.wantsQR(), true);
  h.made.apis[0].listener.emit("connected");
  assert.equal(h.session.wantsQR(), false);
  h.advance(91 * 60000);
  h.session.checkIdle();
  await h.timers.at(-1).fn();
  h.made.apis[1].listener.emit("connected");
  assert.equal(h.session.wantsQR(), true);
  const scanning = h.session.loginQR();
  assert.equal(h.session.wantsQR(), false); // đang chờ quét: không mở lượt QR chồng
  assert.equal(await scanning, true);
  h.made.apis[2].listener.emit("connected");
  assert.deepEqual([h.session.state, h.session.code], ["online", null]);
});

function fakeSocket() {
  const socket = new EventEmitter();
  socket.written = [];
  socket.setEncoding = () => {};
  socket.write = (text) => socket.written.push(text);
  socket.destroy = () => socket.emit("close");
  return socket;
}

test("cầu nối: lệnh ảnh bảng dài chỉ lọt ở kênh mở trần dòng cho nó", () => {
  const image = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(1400000)]);
  const line = `${JSON.stringify({ v: 1, type: "send_image", ref: "r1", thread_id: "1111", du_lieu: image.toString("base64") })}\n`;
  for (const [maxLine, seen] of [[core.MAX_PICTURE_LINE, 1], [undefined, 0]]) {
    const socket = fakeSocket();
    const bridge = new Bridge({ socketPath: "x", maxLine, connect: () => socket });
    const commands = [];
    bridge.on("command", (command) => commands.push(command));
    bridge.start();
    for (let at = 0; at < line.length; at += 65536) socket.emit("data", line.slice(at, at + 65536));
    assert.equal(commands.length, seen);
    if (seen) assert.ok(commands[0].image.equals(image));
  }
});

test("cầu nối: giữ tin lúc bộ não chưa nối, nối thì gửi; lệnh hợp lệ mới tới phiên; đứt thì tự nối lại", () => {
  const sockets = [];
  const timers = [];
  const bridge = new Bridge({ socketPath: "x", connect: () => { const s = fakeSocket(); sockets.push(s); return s; },
    setTimer: (fn, delay) => { timers.push({ fn, delay }); return 1; }, clearTimer: () => {}, random: () => 0.5 });
  const commands = [];
  const notes = [];
  bridge.on("command", (command) => commands.push(command));
  bridge.on("note", (note) => notes.push(note));
  bridge.start();
  bridge.message({ v: 1, type: "message", msg_id: "1" });
  assert.equal(sockets[0].written.length, 0);
  sockets[0].emit("connect");
  assert.deepEqual(sockets[0].written.map((line) => JSON.parse(line).msg_id), ["1"]);
  sockets[0].emit("data", `${JSON.stringify({ v: 1, type: "typing", thread_id: "1111" })}\n{"v":1,"type":"exec","thread_id":"1111"}\n`);
  assert.deepEqual(commands, [{ type: "typing", threadId: "1111", group: false }]);
  assert.deepEqual(notes, ["bad_command_bad_type"]);
  sockets[0].emit("close");
  assert.equal(timers[0].delay, 1000);
  timers[0].fn();
  assert.equal(sockets.length, 2);
  bridge.close();
});

test("tự kiểm chặn mạng: EPERM/EACCES hay quá giờ ở cả cổng API lẫn cổng không ai nghe là có chặn", async () => {
  // Mỗi cổng một kết quả: "timeout" gọi hàm hẹn giờ của socket, mã lỗi thành sự kiện error, "connect" là nối được.
  const fake = (byPort) => ({ port }) => {
    const socket = new EventEmitter();
    const outcome = byPort[port];
    socket.setTimeout = (_ms, onTimeout) => {
      if (outcome === "timeout") setImmediate(onTimeout);
    };
    socket.destroy = () => {};
    if (outcome === "connect") setImmediate(() => socket.emit("connect"));
    else if (outcome !== "timeout") setImmediate(() => socket.emit("error", Object.assign(new Error("x"), { code: outcome })));
    return socket;
  };
  assert.equal(await sandboxed({ connect: fake({ 8780: "EPERM" }) }), true);
  assert.equal(await sandboxed({ connect: fake({ 8780: "EACCES" }) }), true);
  assert.equal(await sandboxed({ connect: fake({ 8780: "ECONNREFUSED" }) }), false);
  assert.equal(await sandboxed({ connect: fake({ 8780: "connect" }) }), false);
  assert.equal(await sandboxed({ connect: fake({ 8780: "EHOSTUNREACH" }) }), false);
  // Kernel bỏ gói tin: cả hai cổng quá giờ (hao, 11/12/2026), hay cổng thử trả EPERM.
  assert.equal(await sandboxed({ connect: fake({ 8780: "timeout", 9: "timeout" }) }), true);
  assert.equal(await sandboxed({ connect: fake({ 8780: "timeout", 9: "EPERM" }) }), true);
  // API treo nhưng không có chặn: cổng không ai nghe từ chối ngay. Cổng thử có ai nghe cũng là thiếu chặn.
  assert.equal(await sandboxed({ connect: fake({ 8780: "timeout", 9: "ECONNREFUSED" }) }), false);
  assert.equal(await sandboxed({ connect: fake({ 8780: "timeout", 9: "connect" }) }), false);
});

// Nhắc tên, tin được trích, đọc ảnh trên Zalo (kênh 0.5.0, 11/12/2026).
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)]);
const PHOTO_URL = "https://b-f1-zpg-r.zdn.vn/1/anh.jpg";

function photo(data = {}) {
  return userMessage({}, { msgId: "7001", msgType: "chat.photo", content: { title: "", href: PHOTO_URL, thumb: "", params: "{}" }, ...data });
}

test("0.5.0: nhắc tên tính theo ký tự Unicode, tin được trích, chú thích ảnh đi lên bộ não; nhắc tên sai khuôn bị bỏ", () => {
  const text = "😀 @Bot còn nợ bao nhiêu"; // emoji chiếm 2 đơn vị UTF-16 nhưng 1 ký tự
  const line = core.normalize(userMessage({ type: 1, threadId: "g" }, { content: text,
    mentions: [{ uid: "999", pos: 3, len: 4, type: 0 }, { uid: "-1", pos: 0, len: 2, type: 1 }, { uid: "x y", pos: 0, len: 1 },
      { uid: "5", pos: 90, len: 1 }, { uid: "6", pos: -1, len: 1 }],
    quote: { ownerId: 999, globalMsgId: 7123456789012345678n, msg: "câu cũ" } })).line;
  assert.deepEqual(line.mentions, [{ uid: "999", pos: 2, len: 4 }, { uid: "-1", pos: 0, len: 1 }]);
  assert.equal([...text].slice(line.mentions[0].pos, line.mentions[0].pos + 4).join(""), "@Bot");
  assert.deepEqual(line.quote, { owner_id: "999", msg_id: "7123456789012345678" });
  assert.deepEqual(core.quoteOf({ ownerId: "999" }), { owner_id: "999" });
  assert.equal(core.quoteOf({ ownerId: "có dấu" }), null);
  const plain = core.normalize(userMessage()).line;
  assert.equal("mentions" in plain || "quote" in plain, false);
  const captioned = core.normalize(photo({ content: { title: "@Bot xem giúp", href: PHOTO_URL }, mentions: [{ uid: "999", pos: 0, len: 4 }] })).line;
  assert.deepEqual([captioned.kind, captioned.text, captioned.mentions], ["image", "@Bot xem giúp", [{ uid: "999", pos: 0, len: 4 }]]);
  assert.equal(core.normalize(photo()).line.text, null);
  const many = Array.from({ length: 30 }, () => ({ uid: "1", pos: 0, len: 1 }));
  assert.equal(core.mentionsOf(many, "abc").length, core.MAX_MENTIONS);
});

test("0.5.0: lệnh fetch_image cần mã tin hợp lệ; ảnh chỉ tải từ https CDN Zalo", () => {
  assert.deepEqual(core.parseCommand(JSON.stringify({ v: 1, type: "fetch_image", msg_id: "7001" })).command, { type: "fetch_image", msgId: "7001" });
  assert.equal(core.parseCommand(JSON.stringify({ v: 1, type: "fetch_image", msg_id: "../x" })).drop, "bad_msg_id");
  const data = (href, msgType = "chat.photo") => ({ msgType, content: { href } });
  assert.equal(core.imageUrl(data(PHOTO_URL)), PHOTO_URL);
  assert.equal(core.imageUrl(data("https://photo-stal.zadn.vn/a.jpg")), "https://photo-stal.zadn.vn/a.jpg");
  for (const bad of ["http://b.zdn.vn/a.jpg", "https://zdn.vn.evil.com/a.jpg", "https://evilzdn.vn/a.jpg", "https://b.zdn.vn:8443/a.jpg",
    "https://u:p@b.zdn.vn/a.jpg", "https://127.0.0.1/a.jpg", "không phải url"]) {
    assert.equal(core.imageUrl(data(bad)), null, bad);
  }
  assert.equal(core.imageUrl(data(PHOTO_URL, "share.file")), null);
  assert.equal(core.imageUrl(null), null);
  assert.equal(core.isImage(JPEG), true);
  assert.equal(core.isImage(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8)])), true);
  assert.equal(core.isImage(Buffer.from("RIFF0000WEBPVP8 ")), true);
  assert.equal(core.isImage(Buffer.from("<html>không phải ảnh</html>")), false);
});

function fakeFetch({ status = 200, chunks = [JPEG], length = null, fail = false } = {}) {
  const calls = [];
  const impl = async (url, options) => {
    calls.push({ url, options });
    if (fail) throw new TypeError("fetch failed");
    return { ok: status === 200, status, headers: { get: (name) => (name === "content-length" ? length : null) },
      body: (async function* body() { for (const chunk of chunks) yield chunk; })() };
  };
  return { impl, calls };
}

test("0.5.0: tải ảnh vào RAM, không theo chuyển hướng; lỗi, quá cỡ thì mã ngắn", async () => {
  const ok = fakeFetch({ chunks: [JPEG.subarray(0, 10), JPEG.subarray(10)] });
  assert.deepEqual(await core.download(PHOTO_URL, { fetchImpl: ok.impl }), JPEG);
  assert.equal(ok.calls[0].options.redirect, "error");
  assert.ok(ok.calls[0].options.signal, "phải có hạn giờ");
  const code = (promise) => promise.then(() => "ok", (error) => error.code);
  assert.equal(await code(core.download(PHOTO_URL, { fetchImpl: fakeFetch({ fail: true }).impl })), "fetch_failed");
  assert.equal(await code(core.download(PHOTO_URL, { fetchImpl: fakeFetch({ status: 404 }).impl })), "http_error");
  assert.equal(await code(core.download(PHOTO_URL, { fetchImpl: fakeFetch({ length: "99999999" }).impl })), "too_big");
  assert.equal(await code(core.download(PHOTO_URL, { fetchImpl: fakeFetch({ chunks: [JPEG, JPEG] }).impl, limit: 30 })), "too_big");
});

test("0.5.0: phiên trả ảnh của tin vừa nhận; tin lạ, tin không phải ảnh, nội dung không phải ảnh thì ok false", async () => {
  const stateDir = stateFolder();
  fs.writeFileSync(path.join(stateDir, "credentials.json"), JSON.stringify({ imei: "i", cookie: [], userAgent: "UA" }));
  const { zca, made } = fakeZca();
  let fetched = fakeFetch();
  const session = new ZaloSession({ zca, stateDir, fetchImpl: (...args) => fetched.impl(...args), setTimer: () => 1, clearTimer: () => {} });
  await session.start();
  const api = made.apis[0];
  api.listener.emit("connected");
  api.listener.emit("message", photo());
  api.listener.emit("message", userMessage({}, { msgId: "7002" }));
  assert.deepEqual(await session.image("7001"), { ok: true, du_lieu: JPEG.toString("base64") });
  assert.equal(fetched.calls[0].url, PHOTO_URL);
  assert.deepEqual(await session.image("7002"), { ok: false, code: "no_image" });
  assert.deepEqual(await session.image("khong-co"), { ok: false, code: "no_image" });
  fetched = fakeFetch({ chunks: [Buffer.from("<html>đăng nhập</html>")] });
  assert.deepEqual(await session.image("7001"), { ok: false, code: "not_image" });
});

test("0.5.0: đăng nhập xong báo uid (kênh gửi lại hello)", () => {
  const stateDir = stateFolder();
  const session = new ZaloSession({ zca: fakeZca().zca, stateDir, setTimer: () => 1, clearTimer: () => {} });
  const seen = [];
  session.on("identity", () => seen.push(session.ownId));
  const listener = new EventEmitter();
  listener.start = () => {};
  session.attach({ getOwnId: () => 999, listener });
  assert.deepEqual(seen, ["999"]);
});
