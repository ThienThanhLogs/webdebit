"use strict";
// Tiến trình kênh `v7-zalo-kenh` (ZALO-BOT-01, specs/zalo-bot.md): giữ phiên nick phụ bằng zca-js, chuyển tin chat riêng sang bộ
// não qua socket Unix và gửi câu trả lời bộ não trả về. Kênh chạy mã bên thứ ba nên unit systemd chặn mạng tới API web; bật
// ZALO_KENH_REQUIRE_SANDBOX=1 thì kênh tự thử nối API trước, nối được là unit sai và kênh không đăng nhập.
//
//   ZALO_KENH_SOCKET   socket của bộ não (mặc định /run/v7-zalo-sock/kenh.sock)
//   ZALO_KENH_STATE    thư mục trạng thái 0700: credentials.json, qr.png, login-request (mặc định /srv/v7/zalo-kenh)
//   ZALO_KENH_GIAY     thư mục nhận giấy bảo hiểm và cặp container–booking (giay.js); không khai thì tắt phần này
//
// Quét QR: tạo file `<ZALO_KENH_STATE>/login-request`; kênh ghi `qr.png` (3 mã, mỗi mã 100 giây) rồi tự xóa khi xong.
// Nhật ký chỉ có mã trạng thái, không có chữ tin hay id.

const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const core = require("./core");
const { GiayNhom } = require("./giay");
const { ZaloSession } = require("./zalo");

// 0.2.0 (11/12/2026): chuyển tin nhóm lên bộ não, gửi trả lời vào nhóm (Q8 sửa đổi).
// 0.3.0 (11/12/2026): tên người gửi trong tin, trả tên nhóm khi bộ não hỏi (trang Bot Zalo).
// 0.4.0 (11/12/2026): trả mọi nhóm nick đang ở (`list_groups` → các dòng `groups`) để trang Bot Zalo bật/tắt bot từng nhóm.
// 0.5.0 (11/12/2026): nhắc tên, tin được trích, chú thích ảnh trong tin; `sent` kèm mã tin vừa gửi; `hello` gửi lại khi biết uid
// nick; tải ảnh khi bộ não xin (`fetch_image` → dòng `image`) — bot nhận ra tin nhóm liên quan, đọc ảnh trên Zalo.
// 0.6.0 (15/12/2026): đứng tin quá lâu thì tự đăng nhập lại một lần, rồi báo `online` kèm mã `no_messages` tới khi có tin.
// 0.7.0 (16/12/2026): tải giấy bảo hiểm và tách cặp container–booking của hai nhóm (giay.js, BAO-HIEM-ZALO-01).
const VERSION = "0.7.0";
const QUEUE_MAX = 50; // tin đến lúc bộ não chưa nối: giữ 50 tin gần nhất, nối lại thì gửi (bộ não tự chống trùng)
const TICK_MS = 10000;
const REFRESH_AT = { hour: 4, minute: 30 }; // giờ VN đăng nhập lại mỗi ngày

function log(text) {
  console.log(`zalo-kenh: ${text}`);
}

// Một lần nối thử: "blocked" (EPERM/EACCES), "timeout", "open", "refused" hay "error" (lỗi khác).
function probe({ host, port, timeoutMs, connect }) {
  return new Promise((resolve) => {
    const socket = connect({ host, port });
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(timeoutMs, () => done("timeout"));
    socket.once("connect", () => done("open"));
    socket.once("error", (error) => {
      if (error.code === "EPERM" || error.code === "EACCES") done("blocked");
      else done(error.code === "ECONNREFUSED" ? "refused" : "error");
    });
  });
}

// Kênh có bị chặn tới API web không. Lọc IP của systemd (eBPF) trả EPERM ở kernel cũ; kernel của hao (7.0, systemd 259,
// đo 11/12/2026) bỏ gói tin nên lần nối chỉ quá giờ. Quá giờ trên loopback còn có thể do API treo đầy hàng chờ, nên thử thêm
// một cổng loopback không ai nghe: không chặn thì máy từ chối ngay (ECONNREFUSED), có chặn thì cũng quá giờ hay EPERM.
// Nối được, bị từ chối hay lỗi khác đều là thiếu chặn; cổng thử có ai nghe thì cũng coi là thiếu chặn (an toàn về phía dừng).
async function sandboxed({ host = "127.0.0.1", port = 8780, closedPort = 9, timeoutMs = 2000, connect = net.connect } = {}) {
  const api = await probe({ host, port, timeoutMs, connect });
  if (api === "blocked") return true;
  if (api !== "timeout") return false;
  const closed = await probe({ host, port: closedPort, timeoutMs, connect });
  return closed === "blocked" || closed === "timeout";
}

// Socket tới bộ não: tự nối lại (1 giây, gấp đôi tới 30 giây), giữ tin trong lúc đứt, kiểm từng lệnh bộ não gửi.
class Bridge extends EventEmitter {
  // `maxLine`: kênh nhận `send_image` thì mở trần dòng lên `core.MAX_PICTURE_LINE`; kênh Zalo chưa nhận ảnh bảng nên giữ trần cũ.
  constructor({ socketPath, maxLine = core.MAX_LINE, connect = (file) => net.createConnection(file), setTimer = setTimeout, clearTimer = clearTimeout, random = Math.random }) {
    super();
    Object.assign(this, { socketPath, maxLine, connect, setTimer, clearTimer });
    this.backoff = new core.Backoff({ base: 1000, max: 30000, random });
    this.socket = null;
    this.queue = [];
    this.timer = null;
    this.closed = false;
  }

  start() {
    if (this.closed) return;
    const socket = this.connect(this.socketPath);
    const lines = new core.LineBuffer(this.maxLine);
    socket.setEncoding("utf8");
    socket.on("connect", () => {
      this.socket = socket;
      this.backoff.reset();
      this.emit("connect");
      const waiting = this.queue;
      this.queue = [];
      for (const line of waiting) this.write(line);
    });
    socket.on("data", (chunk) => {
      for (const raw of lines.push(String(chunk))) {
        const parsed = core.parseCommand(raw);
        if (parsed.command) this.emit("command", parsed.command);
        else this.emit("note", `bad_command_${parsed.drop}`);
      }
    });
    socket.on("error", () => {}); // sự kiện close đi ngay sau
    socket.on("close", () => {
      if (this.socket === socket) this.socket = null;
      if (this.closed) return;
      this.timer = this.setTimer(() => {
        this.timer = null;
        this.start();
      }, this.backoff.next());
    });
  }

  write(payload) {
    if (!this.socket) return false;
    this.socket.write(core.encode(payload));
    return true;
  }

  message(line) {
    if (this.write(line)) return;
    this.queue.push(line);
    if (this.queue.length > QUEUE_MAX) this.queue.shift();
  }

  close() {
    this.closed = true;
    if (this.timer) this.clearTimer(this.timer);
    if (this.socket) this.socket.destroy();
  }
}

function dueForRefresh(lastDay, ms) {
  const vn = core.vnClock(ms);
  const past = vn.hour > REFRESH_AT.hour || (vn.hour === REFRESH_AT.hour && vn.minute >= REFRESH_AT.minute);
  return vn.day !== lastDay && past ? vn.day : null;
}

async function main(env = process.env) {
  const stateDir = env.ZALO_KENH_STATE || "/srv/v7/zalo-kenh";
  const loginRequest = path.join(stateDir, "login-request");
  fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  const bridge = new Bridge({ socketPath: env.ZALO_KENH_SOCKET || "/run/v7-zalo-sock/kenh.sock" });
  let session = null;
  let current = { state: "connecting", code: null };
  const report = (state, code) => {
    current = { state, code };
    bridge.write({ type: "state", state, code });
    log(`state ${state}${code ? ` ${code}` : ""}`);
  };
  const hello = () => bridge.write({ type: "hello", kenh_version: VERSION,
    own_id: session && core.ID.test(session.ownId || "") ? session.ownId : null });
  bridge.on("connect", () => {
    hello();
    bridge.write({ type: "state", ...current });
  });
  bridge.on("note", log);
  process.on("unhandledRejection", () => log("unhandled_rejection"));
  bridge.start();
  if (env.ZALO_KENH_REQUIRE_SANDBOX === "1" && !(await sandboxed())) {
    report("sandbox_missing", "api_reachable"); // không đăng nhập; chờ người sửa unit
    return;
  }
  const zca = await import("zca-js");
  session = new ZaloSession({ zca, stateDir });
  session.on("state", report);
  session.on("message", (line) => bridge.message(line));
  session.on("note", log);
  session.on("identity", hello);
  const giay = GiayNhom.open({ outDir: env.ZALO_KENH_GIAY, stateDir, note: log });
  if (giay) session.on("raw", (message) => giay.live(message));
  bridge.on("command", async (command) => {
    if (command.type === "typing") {
      await session.typing(command.threadId, command.group);
      return;
    }
    if (command.type === "fetch_image") {
      bridge.write({ type: "image", msg_id: command.msgId, ...(await session.image(command.msgId)) });
      return;
    }
    if (command.type === "list_groups") {
      for (const page of core.groupPages(await session.listGroups())) bridge.write(page);
      return;
    }
    if (command.type === "group_name") {
      bridge.write({ type: "group_name", thread_id: command.threadId, name: await session.groupName(command.threadId) });
      return;
    }
    const result = await session.send(command.threadId, command.text, command.quoteMsgId, command.group);
    bridge.write({ type: "sent", ref: command.ref, ok: result.ok, code: result.code, ...(result.msgId ? { msg_id: result.msgId } : {}) });
  });
  await session.start();
  let refreshedDay = core.vnClock(Date.now()).day;
  const interval = setInterval(() => {
    if (fs.existsSync(loginRequest)) {
      fs.rmSync(loginRequest, { force: true });
      if (session.wantsQR()) session.loginQR().catch(() => log("qr_error"));
    }
    const day = dueForRefresh(refreshedDay, Date.now());
    if (day) {
      refreshedDay = day;
      session.refresh();
    }
    session.checkIdle();
    if (giay && session.state === "online" && giay.due()) giay.visit(session.api).catch(() => log("giay_error"));
  }, TICK_MS);
  const shutdown = () => {
    clearInterval(interval);
    session.stop();
    bridge.close();
    setTimeout(() => process.exit(0), 200);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`zalo-kenh: dừng vì lỗi ${error && error.name}`);
    process.exit(1);
  });
}

module.exports = { Bridge, sandboxed, dueForRefresh, VERSION, QUEUE_MAX };
