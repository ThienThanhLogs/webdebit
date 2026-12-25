"use strict";
// Kênh WeChat qua iLink (WECHAT-BOT-01): khuôn tin, đăng nhập QR, lấy tin, gửi trả lời. Mạng là hàm giả, không gọi iLink thật.

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const core = require("../kenh/core");
const ilink = require("./ilink");
const { Kenh, VERSION } = require("./kenh");

const BOT = "bot1@im.bot";
const PEER = "o9c_a-B1@im.wechat";
const THREAD = "o9c_a-B1:im.wechat";
const BOT2 = "bot2@im.bot";   // người thứ hai và bot của người đó
const PEER2 = "o2_x@im.wechat";
const THREAD2 = "o2_x:im.wechat";
const raw = { message_id: "m1", from_user_id: PEER, to_user_id: BOT, message_type: 1, create_time_ms: 5000, context_token: "ctx-1",
  item_list: [{ type: 1, text_item: { text: "còn nợ bao nhiêu" } }] };
const account = () => ({ bot_id: BOT, token: "t", base_url: ilink.LOGIN_BASE, owner: THREAD, cursor: "c0" });

// Hai câu trả lời của iLink cho một lượt quét QR thành công.
const scan = (code, bot, token, peer) => [{ qrcode: code, qrcode_img_content: `link-${code}` },
  { status: "confirmed", ilink_bot_id: bot, bot_token: token, baseurl: ilink.LOGIN_BASE, ilink_user_id: peer }];

// Mạng giả: mỗi lượt gọi lấy một câu trả lời (Response, lỗi để ném, hay object thành JSON) và ghi lại lượt gọi.
function network(...replies) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, headers: options.headers, body: typeof options.body === "string" ? JSON.parse(options.body) : options.body ?? null });
    assert.ok(replies.length, `gọi thừa: ${url}`);
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    return reply instanceof Response ? reply : Response.json(reply);
  };
  return { calls, fetchImpl, sleep: async () => {} };
}

function timeoutError() {
  return Object.assign(new Error("het gio"), { name: "TimeoutError" });
}

class FakeBridge extends EventEmitter {
  constructor() {
    super();
    this.lines = [];
  }

  write(line) {
    this.lines.push(line);
    return true;
  }

  message(line) {
    this.lines.push(line);
  }

  of(type) {
    return this.lines.filter((line) => line.type === type);
  }
}

const folders = [];
test.after(() => folders.forEach((folder) => fs.rmSync(folder, { recursive: true, maxRetries: 3 })));

// `saved`: tài khoản ở account.json; `second`: tài khoản ở account-2.json.
function setup(net, { saved = account(), second = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wechat-kenh-"));
  folders.push(dir);
  if (saved) fs.writeFileSync(path.join(dir, "account.json"), JSON.stringify(saved));
  if (second) fs.writeFileSync(path.join(dir, "account-2.json"), JSON.stringify(second));
  const bridge = new FakeBridge();
  const notes = [];
  const kenh = new Kenh({ dir, bridge, fetchImpl: net.fetchImpl, sleep: net.sleep, note: (text) => notes.push(text) });
  const bot = (name = "account.json") => kenh.accounts.find((entry) => entry.name === name);
  return { dir, bridge, kenh, notes, bot, poll: (name) => kenh.poll(bot(name)), settled: () => Promise.all(kenh.sending.values()),
    stored: (name = "account.json") => JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")) };
}

function sendCommand(ref, text, thread = THREAD) {
  return core.parseCommand(JSON.stringify({ v: 1, type: "send", ref, thread_id: thread, text, quote_msg_id: "m1" })).command;
}

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100, 7)]);
const picture = (ref, change = {}) => core.parseCommand(JSON.stringify({ v: 1, type: "send_image", ref, thread_id: THREAD,
  du_lieu: PNG.toString("base64"), ...change }));
const uploaded = () => new Response("", { headers: { "x-encrypted-param": "param-1" } });

test("ảnh bảng: mã hóa, tải lên CDN không kèm token, gửi sau câu chữ, WeChat mở lại được đúng ảnh", async () => {
  const net = network({ ret: 0 }, { ret: 0, upload_full_url: "https://novac2c.cdn.weixin.qq.com/c2c/upload?a=1" }, uploaded(), { ret: 0 });
  const { kenh, bot, bridge, settled } = setup(net);
  kenh.receive(bot(), raw);
  bridge.emit("command", sendCommand("r1", "Có 2 khách trễ."));
  bridge.emit("command", picture("r2").command);
  await settled();
  const [text, ask, put, send] = net.calls;
  assert.equal(text.body.msg.item_list[0].text_item.text, "Có 2 khách trễ.");
  assert.ok(ask.url.endsWith("/ilink/bot/getuploadurl"));
  assert.deepEqual([ask.body.media_type, ask.body.to_user_id, ask.body.rawsize, ask.body.filesize, ask.body.rawfilemd5],
    [1, PEER, PNG.length, put.body.length, crypto.createHash("md5").update(PNG).digest("hex")]);
  assert.equal(put.url, "https://novac2c.cdn.weixin.qq.com/c2c/upload?a=1");
  assert.deepEqual(put.headers, { "Content-Type": "application/octet-stream" });
  const { msg } = send.body;
  const { media, mid_size: size } = msg.item_list[0].image_item;
  assert.deepEqual([msg.item_list[0].type, msg.context_token, media.encrypt_query_param, media.encrypt_type, size], [2, "ctx-1", "param-1", 1, put.body.length]);
  const hex = Buffer.from(media.aes_key, "base64").toString();   // base64 của chuỗi hex, cùng khóa đã báo lúc xin chỗ
  assert.equal(hex, ask.body.aeskey);
  const decipher = crypto.createDecipheriv("aes-128-ecb", Buffer.from(hex, "hex"), null);
  assert.deepEqual(Buffer.concat([decipher.update(put.body), decipher.final()]), PNG);
  assert.deepEqual(bridge.of("sent").map((line) => [line.ref, line.ok]), [["r1", true], ["r2", true]]);
});

test("ảnh bảng: iLink chỉ trả upload_param thì tải lên CDN của WeChat", async () => {
  const net = network({ ret: 0, upload_param: "a+b/c=" }, uploaded(), { ret: 0 });
  await ilink.sendImage(account(), PEER, PNG, null, net);
  assert.equal(net.calls[1].url, `https://novac2c.cdn.weixin.qq.com/c2c/upload?encrypted_query_param=a%2Bb%2Fc%3D&filekey=${net.calls[0].body.filekey}`);
});

test("ảnh bảng không tải lên được thì báo lỗi để bộ não gửi bằng chữ, không gửi tin ảnh", async () => {
  const link = { ret: 0, upload_full_url: "https://novac2c.cdn.weixin.qq.com/up" };
  for (const [code, ...replies] of [["upload_failed", link, new Response("", { status: 500 })], ["upload_failed", link, new Response("")],
    ["upload_failed", link, new Error("dut mang")], ["bad_host", { ret: 0, upload_full_url: "https://ke-xau.example/up" }],
    ["bad_reply", { ret: 0 }], ["session_expired", { ret: -14 }], ["ilink_error", { ret: 5 }]]) {
    const net = network(...replies);
    const { kenh, bot, bridge, settled } = setup(net);
    kenh.receive(bot(), raw);
    bridge.emit("command", picture("r1").command);
    await settled();
    assert.deepEqual(bridge.of("sent").map((line) => [line.ok, line.code]), [[false, code]]);
    assert.equal(net.calls.length, replies.length);
  }
});

test("lệnh gửi ảnh chỉ nhận base64 của một ảnh, trong cỡ cho phép", () => {
  assert.deepEqual(picture("r1").command.image, PNG);
  for (const bad of [undefined, "", "không phải base64", Buffer.from("<html>").toString("base64"), PNG.toString("base64") + "A".repeat(2000000)]) {
    assert.equal(picture("r1", { du_lieu: bad }).drop, "bad_image");
  }
  assert.equal(picture("../x").drop, "bad_ref");
});

test("tin chữ thành dòng giao thức, mã người đổi qua đổi lại được", () => {
  const { line } = ilink.normalize(raw, BOT, 9000);
  assert.deepEqual(line, { type: "message", msg_id: "m1", thread_id: THREAD, from_id: THREAD, ts: 5000, kind: "text", text: "còn nợ bao nhiêu" });
  assert.equal(ilink.userId(line.thread_id), PEER);
  assert.equal(ilink.normalize({ ...raw, create_time_ms: undefined }, BOT, 9000).line.ts, 9000);
});

test("bỏ tin của bot, tin nhóm và mã sai khuôn", () => {
  const drop = (change) => ilink.normalize({ ...raw, ...change }, BOT, 9000).drop;
  assert.equal(drop({ from_user_id: BOT }), "self");
  assert.equal(drop({ message_type: 2 }), "self");
  assert.equal(drop({ group_id: "g1" }), "group");
  assert.equal(drop({ room_id: "g1" }), "group");
  assert.equal(drop({ from_user_id: "a:b@im.wechat" }), "bad_id");
  assert.equal(drop({ from_user_id: "khong-co-a-cong" }), "bad_id");
  assert.equal(drop({ message_id: undefined }), "bad_id");
  assert.equal(drop({ item_list: [] }), "empty");
  assert.equal(ilink.normalize(null, BOT, 9000).drop, "shape");
});

test("tin không có chữ đi lên với loại của nó, tin quá dài vẫn lọt một dòng", () => {
  const image = ilink.normalize({ ...raw, item_list: [{ type: 2, image_item: {} }] }, BOT, 9000).line;
  assert.deepEqual([image.kind, image.text], ["image", null]);
  assert.equal(ilink.normalize({ ...raw, item_list: [{ type: 3 }] }, BOT, 9000).line.kind, "other");
  const long = ilink.normalize({ ...raw, item_list: [{ type: 1, text_item: { text: "ữ".repeat(9000) } }] }, BOT, 9000).line;
  assert.equal(long.text.length, 4001);   // bộ não cắt ở 4000 và đánh dấu đã cắt
  assert.ok(Buffer.byteLength(core.encode(long)) <= core.MAX_LINE);
});

test("chỉ nhận máy chủ iLink trên weixin.qq.com và wechat.com (nick quốc tế)", () => {
  assert.equal(ilink.trustedBase("https://ilinkai.wechat.com"), "https://ilinkai.wechat.com");
  assert.equal(ilink.trustedBase("https://sz.weixin.qq.com/abc"), "https://sz.weixin.qq.com");
  for (const bad of ["http://ilinkai.weixin.qq.com", "https://weixin.qq.com.example", "https://xweixin.qq.com", "https://xwechat.com",
    "https://wechat.com.example", "https://wechat.qq.com", "https://a@ilinkai.weixin.qq.com",
    "https://ilinkai.weixin.qq.com:8443", "khong phai url"]) {
    assert.throws(() => ilink.trustedBase(bad), { code: "bad_host" }, bad);
  }
});

test("quét QR: mã hết hạn thì xin mã mới, chuyển máy chủ, rồi lưu tài khoản và xóa chữ QR", async () => {
  const net = network(
    { qrcode: "q1", qrcode_img_content: "link-1" }, { status: "expired" },
    { qrcode: "q2", qrcode_img_content: "link-2" }, timeoutError(), { status: "scaned" },
    { status: "scaned_but_redirect", redirect_host: "sz.weixin.qq.com" },
    { status: "confirmed", ilink_bot_id: BOT, bot_token: "moi", baseurl: "https://sz.weixin.qq.com", ilink_user_id: PEER },
  );
  const { kenh, dir, stored, bridge } = setup(net, { saved: null });
  fs.writeFileSync(path.join(dir, "login-request"), "");
  const links = [];
  const write = kenh.write.bind(kenh);
  kenh.write = (name, text) => {
    if (name === "qr-link.txt") links.push(text);
    write(name, text);
  };
  await kenh.login();
  assert.deepEqual(links, ["link-1", "link-2"]);
  assert.deepEqual(stored(), { bot_id: BOT, token: "moi", base_url: "https://sz.weixin.qq.com", owner: THREAD, cursor: "" });
  assert.deepEqual(fs.readdirSync(dir), ["account.json"]);
  assert.ok(net.calls.at(-1).url.startsWith("https://sz.weixin.qq.com/ilink/bot/get_qrcode_status?qrcode=q2"));
  assert.equal(bridge.of("state").at(-1).state, "login_pending");
});

test("quét QR lỗi thì tài khoản cũ còn nguyên", async () => {
  const bad = [{ qrcode: "q1", qrcode_img_content: "link-1" },
    { status: "confirmed", ilink_bot_id: BOT, bot_token: "moi", baseurl: "https://ke-xau.example", ilink_user_id: PEER }];
  const { kenh, stored, bot, dir, notes } = setup(network(...bad));
  assert.equal(await kenh.login(), null);
  assert.deepEqual(stored(), account());
  assert.deepEqual(bot().saved, account());
  assert.equal(notes.at(-1), "login bad_host");
  assert.deepEqual(fs.readdirSync(dir), ["account.json"]);
  const first = setup(network(...bad), { saved: null });   // chưa có bot nào: bộ não cũng biết vì sao
  await first.kenh.login();
  assert.deepEqual(first.bridge.of("state").at(-1), { type: "state", state: "login_required", code: "bad_host" });
});

test("người thứ hai quét QR thì thêm một bot, người đã có bot quét lại thì thay đúng bot của họ", async () => {
  const net = network(...scan("q1", BOT2, "t2", PEER2), ...scan("q2", "bot3@im.bot", "t3", PEER));
  const { kenh, dir, stored, bot, notes } = setup(net);
  const old = bot();
  await kenh.login();
  assert.deepEqual([stored().token, stored("account-2.json").token, stored("account-2.json").owner], ["t", "t2", THREAD2]);
  kenh.receive(old, raw);
  await kenh.login();
  assert.deepEqual(fs.readdirSync(dir).sort(), ["account-2.json", "account.json"]);
  assert.deepEqual([stored().bot_id, stored().token, stored().cursor], ["bot3@im.bot", "t3", ""]);
  assert.equal(stored("account-2.json").token, "t2");
  assert.equal(kenh.accounts.length, 2);
  assert.equal(kenh.routes.size, 0);   // không trả lời qua bot cũ nữa
  assert.deepEqual(notes.filter((text) => text.startsWith("account")), ["account-2.json added", "account.json replaced"]);
});

test("bot bị thay lúc đang chờ tin thì không ghi đè file của bot mới", async () => {
  const net = network({ ret: 0, msgs: [raw], get_updates_buf: "cu" });
  const { kenh, bot, bridge, stored } = setup(net);
  const turn = kenh.poll(bot());
  kenh.accounts = [];
  await turn;
  assert.equal(stored().cursor, "c0");
  assert.deepEqual(bridge.lines, []);
});

test("file tài khoản hỏng thì bỏ qua, bot khác vẫn chạy và file đó không bị ghi đè", async () => {
  const { kenh, dir, stored } = setup(network(...scan("q1", "bot3@im.bot", "t3", "o3@im.wechat")), { second: { base_url: "https://ke-xau.example" } });
  assert.deepEqual(kenh.accounts.map((entry) => entry.name), ["account.json"]);
  await kenh.login();
  assert.equal(stored("account-2.json").base_url, "https://ke-xau.example");
  assert.equal(stored("account-3.json").token, "t3");
  assert.equal(fs.readdirSync(dir).length, 3);
});

test("chờ người thứ hai quét QR thì người thứ nhất vẫn được trả lời; quét xong bot mới nhận tin ngay", async () => {
  const until = async (ready) => {
    for (let turn = 0; !ready(); turn += 1) {
      assert.ok(turn < 1000, "chờ quá lâu");
      await new Promise((resolve) => setImmediate(resolve));
    }
  };
  const inbox = { t: [raw], t2: [{ ...raw, message_id: "m2", from_user_id: PEER2, context_token: "ctx-9" }] };
  const posted = [];
  let scanned = false;
  let over = false;
  const fetchImpl = async (url, options) => {
    if (url.includes("get_bot_qrcode")) return Response.json({ qrcode: "q", qrcode_img_content: "link" });
    if (url.includes("get_qrcode_status")) return Response.json(scanned ? scan("q", BOT2, "t2", PEER2)[1] : { status: "wait" });
    const token = options.headers.Authorization.slice("Bearer ".length);
    if (url.endsWith("sendmessage")) {
      posted.push([token, JSON.parse(options.body).msg.to_user_id, JSON.parse(options.body).msg.context_token]);
      return Response.json({ ret: 0 });
    }
    return Response.json({ ret: 0, msgs: inbox[token].splice(0), get_updates_buf: "c1" });
  };
  // Hết test thì mọi vòng dừng ở lượt nghỉ kế tiếp: lời hứa không bao giờ xong, không giữ tiến trình.
  const sleep = () => new Promise((resolve) => { if (!over) setImmediate(resolve); });
  const { kenh, dir, bridge } = setup({ fetchImpl, sleep });
  fs.writeFileSync(path.join(dir, "login-request"), "");
  kenh.run();
  await until(() => fs.existsSync(path.join(dir, "qr-link.txt")) && bridge.of("message").length === 1);
  bridge.emit("command", sendCommand("r1", "một"));
  await until(() => posted.length === 1);
  assert.ok(kenh.scanning);
  scanned = true;
  await until(() => bridge.of("message").length === 2);
  bridge.emit("command", sendCommand("r2", "hai", THREAD2));
  await until(() => posted.length === 2);
  over = true;
  assert.deepEqual(posted, [["t", PEER, "ctx-1"], ["t2", PEER2, "ctx-9"]]);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["account-2.json", "account.json"]);
});

test("một bot hết phiên: kênh vẫn online kèm mã lỗi, nhật ký nói file nào; hết bot nhận tin mới báo cần quét QR", async () => {
  const net = network({ ret: 0 }, { ret: -14 }, { ret: -14 }, { ret: 0 });
  const { bridge, poll, notes } = setup(net, { second: { ...account(), bot_id: BOT2, token: "t2", owner: THREAD2 } });
  await poll();
  await poll("account-2.json");
  await poll();
  await poll("account-2.json");
  assert.deepEqual(bridge.of("state").map((line) => `${line.state}/${line.code}`),
    ["online/null", "online/session_expired", "login_required/session_expired", "online/session_expired"]);
  assert.ok(notes.includes("account-2.json login_required session_expired"));
  assert.ok(!notes.join().includes("im.wechat"));
});

test("câu gửi của một người bị kẹt thì người khác vẫn nhận được câu trả lời", async () => {
  const stuck = { ...raw, from_user_id: PEER2, message_id: "m2" };
  const fetchImpl = (url, options) => (JSON.parse(options.body).msg.to_user_id === PEER2 ? new Promise(() => {}) : Promise.resolve(Response.json({ ret: 0 })));
  const { kenh, bot, bridge } = setup({ fetchImpl, sleep: async () => {} });
  kenh.receive(bot(), raw);
  kenh.receive(bot(), stuck);
  bridge.emit("command", sendCommand("r1", "một", THREAD2));
  bridge.emit("command", sendCommand("r2", "hai"));
  await kenh.sending.get(THREAD);
  assert.deepEqual(bridge.of("sent").map((line) => [line.ref, line.ok]), [["r2", true]]);
});

test("chưa có tài khoản thì báo cần quét QR, không gọi mạng", async () => {
  const { kenh, bridge } = setup({ ...network(), sleep: () => new Promise(() => {}) }, { saved: null });
  kenh.run();
  assert.deepEqual(bridge.lines, [{ type: "state", state: "login_required", code: "no_credentials" }]);
});

test("tin tới, bộ não trả lời: gửi đúng người kèm context_token mới nhất, mốc lưu sau khi chuyển tin", async () => {
  const net = network({ ret: 0, msgs: [raw, { ...raw, message_id: "m2", context_token: "ctx-2" }], get_updates_buf: "c1" }, { ret: 0 });
  const { bridge, stored, poll, settled } = setup(net);
  await poll();
  assert.deepEqual(bridge.of("message").map((line) => line.msg_id), ["m1", "m2"]);
  assert.equal(net.calls[0].body.get_updates_buf, "c0");
  assert.equal(net.calls[0].headers.Authorization, "Bearer t");
  assert.equal(stored().cursor, "c1");
  bridge.emit("command", sendCommand("r1", "Còn nợ 0 đồng."));
  await settled();
  const { msg } = net.calls[1].body;
  assert.deepEqual([msg.to_user_id, msg.context_token, msg.item_list[0].text_item.text], [PEER, "ctx-2", "Còn nợ 0 đồng."]);
  const [sent] = bridge.of("sent");
  assert.deepEqual([sent.ref, sent.ok, sent.code, sent.msg_id], ["r1", true, null, msg.client_id]);
  assert.match(sent.msg_id, core.ID);   // bộ não nhớ mã này để nhận ra báo sai
});

test("hai tin có mã 64 bit liền nhau vẫn là hai mã", async () => {
  const body = `{"ret":0,"get_updates_buf":"c1","msgs":[${["7447123456789012345", "7447123456789012346"].map((id) =>
    JSON.stringify({ ...raw, message_id: "X" }).replace('"X"', id)).join(",")}]}`;
  const { bridge, poll } = setup(network(new Response(body)));
  await poll();
  assert.deepEqual(bridge.of("message").map((line) => line.msg_id), ["7447123456789012345", "7447123456789012346"]);
});

test("hết lượt chờ không có tin là bình thường: vẫn online, giữ mốc", async () => {
  const net = network(new Response("", { status: 524 }), timeoutError());
  const { bridge, stored, poll } = setup(net);
  await poll();
  await poll();
  assert.deepEqual(bridge.of("state").map((line) => line.state), ["online"]);
  assert.equal(stored().cursor, "c0");
});

test("hết phiên thì báo cần quét QR nhưng giữ tài khoản; lỗi mạng thì báo mất kết nối", async () => {
  const net = network({ ret: -14 }, new Error("dut mang"), { errcode: 5 });
  const { bridge, stored, poll } = setup(net);
  for (let turn = 0; turn < 3; turn += 1) await poll();
  assert.deepEqual(bridge.of("state").map((line) => `${line.state}/${line.code}`),
    ["login_required/session_expired", "offline/fetch_failed", "offline/ilink_error"]);
  assert.deepEqual(stored(), account());
});

test("iLink từ chối thì thử lại một lần không kèm context_token; không rõ kết quả thì không gửi lại", async () => {
  const net = network({ ret: 0, msgs: [raw], get_updates_buf: "c1" }, { ret: -2, errmsg: "prepare failed" }, { ret: 0 }, timeoutError());
  const { bridge, poll, settled } = setup(net);
  await poll();
  bridge.emit("command", sendCommand("r1", "một"));
  bridge.emit("command", sendCommand("r2", "hai"));
  await settled();
  assert.deepEqual(net.calls.slice(1).map((call) => [call.body.msg.item_list[0].text_item.text, call.body.msg.context_token]),
    [["một", "ctx-1"], ["một", undefined], ["hai", "ctx-1"]]);
  assert.equal(net.calls[1].body.msg.client_id, net.calls[2].body.msg.client_id);
  assert.deepEqual(bridge.of("sent").map((line) => [line.ref, line.ok, line.code]), [["r1", true, null], ["r2", false, "timeout"]]);
});

test("không gửi cho người chưa nhắn kể từ khi kênh chạy", async () => {
  const net = network();
  const { bridge, settled } = setup(net);
  bridge.emit("command", sendCommand("r1", "chào", "nguoi-la:im.wechat"));
  await settled();
  assert.deepEqual(bridge.of("sent"), [{ type: "sent", ref: "r1", ok: false, code: "no_thread" }]);
});

test("nối lại bộ não thì khai phiên bản, gửi được ảnh và trạng thái đang có", async () => {
  const { bridge, poll } = setup(network({ ret: 0 }));
  await poll();
  bridge.lines.length = 0;
  bridge.emit("connect");
  assert.deepEqual(bridge.lines, [{ type: "hello", kenh_version: VERSION, own_id: null, gui_anh: true, noi: true },
    { type: "state", state: "online", code: null }, { type: "accounts", accounts: [{ owner: THREAD, state: "online", code: null }] }]);
});

// Lệnh của bộ não cho trang Nối WeChat (mục 8): đi qua đúng bộ kiểm lệnh như dòng thật trên socket.
const order = (type, rest) => core.parseCommand(JSON.stringify({ v: 1, type, ...rest })).command;

// Chạy một lượt quét từ web tới khi xong; bot mới không vào vòng lấy tin (có test riêng ở trên).
async function pairUp(net, options) {
  const ready = setup(net, options);
  const served = [];
  ready.kenh.serve = (entry) => served.push(entry.name);
  ready.bridge.emit("command", order("login", { ref: "n1" }));
  while (ready.kenh.logins.size) await new Promise((resolve) => setImmediate(resolve));
  return { ...ready, served };
}

test("nối từ web: mã mới, đã quét, xong đều báo bộ não; mã QR không ghi ra đĩa, bot mới chạy ngay", async () => {
  const [ask, done] = scan("q2", BOT2, "t2", PEER2);
  const net = network({ qrcode: "q1", qrcode_img_content: "link-1" }, { status: "expired" }, ask, { status: "scaned" }, { status: "scaned" }, done);
  const { bridge, dir, stored, served } = await pairUp(net);
  assert.deepEqual(bridge.lines.filter((line) => line.ref), [{ type: "qr", ref: "n1", link: "link-1" }, { type: "qr", ref: "n1", link: "link-q2" },
    { type: "qr_scanned", ref: "n1" }, { type: "login_done", ref: "n1", code: null, ok: true, owner: THREAD2 }]);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["account-2.json", "account.json"]);
  assert.equal(stored("account-2.json").token, "t2");
  assert.deepEqual(served, ["account-2.json"]);
  assert.deepEqual(bridge.of("accounts").at(-1).accounts.map((row) => row.owner), [THREAD, THREAD2]);
});

test("nối từ web: thôi giữa chừng, không rõ người quét hay hỏng thì không giữ bot mới", async () => {
  const [ask, done] = scan("q1", BOT2, "t2", PEER2);
  const nameless = { ...done };
  delete nameless.ilink_user_id;
  for (const [code, ...replies] of [["no_owner", ask, nameless], ["bad_host", ask, { ...done, baseurl: "https://ke-xau.example" }]]) {
    const { bridge, dir, served } = await pairUp(network(...replies));
    assert.deepEqual(bridge.of("login_done"), [{ type: "login_done", ref: "n1", code, ok: false }]);
    assert.deepEqual([fs.readdirSync(dir), served], [["account.json"], []]);
  }
  // Bấm Thôi lúc điện thoại vừa xác nhận: bot vừa tạo bị bỏ, tài khoản cũ còn nguyên.
  const net = network(ask, done);
  const { bridge, kenh, dir } = setup(net);
  bridge.emit("command", order("login", { ref: "n1" }));
  bridge.emit("command", order("login_cancel", { ref: "n1" }));
  while (kenh.logins.size) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(bridge.of("login_done")[0].code, "cancelled");
  assert.deepEqual(fs.readdirSync(dir), ["account.json"]);
});

test("nối từ web: bộ não vừa tắt đúng lúc quét xong thì bỏ bot của người mới, người cũ vẫn giữ bot", async () => {
  for (const [peer, files] of [[PEER2, ["account.json"]], [PEER, ["account.json"]]]) {
    const { kenh, bridge, dir } = setup(network(...scan("q1", BOT2, "t2", peer)));
    kenh.serve = () => {};
    const write = bridge.write.bind(bridge);
    bridge.write = (line) => line.type !== "login_done" && write(line);
    bridge.emit("command", order("login", { ref: "n1" }));
    while (kenh.logins.size) await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(fs.readdirSync(dir), files);
    assert.deepEqual(kenh.accounts.map((entry) => entry.saved.token), [peer === PEER ? "t2" : "t"]);
  }
});

test("nối từ web: quá số lượt cùng lúc thì báo bận; bộ não nối lại thì bỏ các lượt cũ", async () => {
  const net = { calls: [], fetchImpl: async (url) => Response.json(url.includes("get_bot_qrcode") ? { qrcode: "q", qrcode_img_content: "link" } : { status: "wait" }),
    sleep: () => new Promise((resolve) => setImmediate(resolve)) };
  const { kenh, bridge } = setup(net);
  for (let n = 1; n <= 6; n += 1) bridge.emit("command", order("login", { ref: `n${n}` }));
  assert.deepEqual(bridge.of("login_done"), [{ type: "login_done", ref: "n6", code: "busy", ok: false }]);
  bridge.emit("connect");
  while (kenh.logins.size) await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(bridge.of("login_done").slice(1).map((line) => line.code), Array(5).fill("cancelled"));
});

test("bỏ bot của một người: xóa file, thôi nhận tin, báo lại danh sách kể cả khi không còn bot nào của họ", async () => {
  const { kenh, bridge, dir, bot } = setup(network(), { second: { ...account(), bot_id: BOT2, token: "t2", owner: THREAD2 } });
  kenh.receive(bot(), raw);
  bridge.emit("command", order("logout", { owner: THREAD }));
  assert.deepEqual(fs.readdirSync(dir), ["account-2.json"]);
  assert.deepEqual([kenh.accounts.map((entry) => entry.name), kenh.routes.size], [["account-2.json"], 0]);
  bridge.emit("command", order("logout", { owner: THREAD }));
  assert.deepEqual(bridge.of("accounts").map((line) => line.accounts.map((row) => row.owner)), [[THREAD2], [THREAD2]]);
});

test("lệnh nối và bỏ sai khuôn thì bỏ", () => {
  for (const [line, drop] of [[{ type: "login" }, "bad_ref"], [{ type: "login", ref: "../x" }, "bad_ref"], [{ type: "login_cancel", ref: 5 }, "bad_ref"],
    [{ type: "logout", owner: PEER }, "bad_owner"], [{ type: "logout" }, "bad_owner"]]) {
    assert.deepEqual(core.parseCommand(JSON.stringify({ v: 1, ...line })), { drop });
  }
});
