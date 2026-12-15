"use strict";
// Tiến trình kênh `v7-wechat-kenh` (WECHAT-BOT-01, specs/bot-wechat.md): lấy tin chat riêng từ iLink, chuyển sang một bản riêng của
// bộ não bot Zalo qua socket Unix và gửi câu trả lời về WeChat. Cầu nối, khuôn dòng và lần thử chặn mạng dùng của kênh Zalo.
//
//   WECHAT_KENH_SOCKET   socket của bộ não (mặc định /run/v7-wechat-sock/kenh.sock)
//   WECHAT_KENH_STATE    thư mục trạng thái 0700: account.json, login-request, qr-link.txt (mặc định /srv/v7/wechat-kenh)
//
// Quét QR: tạo file `<WECHAT_KENH_STATE>/login-request`; kênh ghi `qr-link.txt` (chữ phải vẽ thành QR) rồi tự xóa khi xong.
// Nhật ký chỉ có mã trạng thái, không có chữ tin, mã người hay token.

const fs = require("node:fs");
const path = require("node:path");
const core = require("../kenh/core");
const { Bridge, sandboxed } = require("../kenh/kenh");
const ilink = require("./ilink");

// Dưới 0.5.0 thì bộ não không xin ảnh (`anh_zalo.kenh_reads`): tin ảnh nhận câu "chưa đọc ảnh".
const VERSION = "0.1.0";
const RELEASE = "/srv/v7/auto-releases/current";
const RELEASE_CHECK_MS = 60000;
const TICK_MS = 5000;
const IDLE_MS = 1000; // nghỉ sau mỗi lượt không có tin, phòng khi iLink trả lời ngay thay vì giữ lượt chờ
const EXPIRED_TICKS = 120; // hết phiên: cứ 10 phút thử lại một lần, trong lúc đó vẫn nhận yêu cầu quét QR

function log(text) {
  console.log(`wechat-kenh: ${text}`);
}

// Mã lỗi gửi bộ não: lỗi của hệ điều hành (`EACCES`…) không đúng khuôn mã của giao thức thì đổi sang mã chung.
function codeOf(error, fallback) {
  return core.CODE.test(error?.code || "") ? error.code : fallback;
}

class Kenh {
  constructor({ dir, bridge, fetchImpl = globalThis.fetch, sleep = ilink.delay, note = log }) {
    Object.assign(this, { dir, bridge, sleep, note, net: { fetchImpl, sleep } });
    this.backoff = new core.Backoff();
    this.tokens = new Map(); // cuộc → context_token của tin mới nhất: iLink cần nó để nhận câu trả lời
    this.current = { state: "connecting", code: null };
    this.sending = Promise.resolve();
    this.account = this.read();
    bridge.on("connect", () => {
      bridge.write({ type: "hello", kenh_version: VERSION, own_id: null });
      bridge.write({ type: "state", ...this.current });
    });
    // Câu dài đi thành nhiều lệnh `send`: gửi lần lượt để tới đúng thứ tự.
    bridge.on("command", (command) => {
      if (command.type === "send") this.sending = this.sending.then(() => this.send(command));
    });
  }

  file(name) {
    return path.join(this.dir, name);
  }

  read() {
    try {
      const saved = JSON.parse(fs.readFileSync(this.file("account.json"), "utf8"));
      return { ...saved, base_url: ilink.trustedBase(saved.base_url) };
    } catch {
      return null;
    }
  }

  write(name, text) {
    fs.writeFileSync(this.file(`${name}.new`), text, { mode: 0o600 });
    fs.renameSync(this.file(`${name}.new`), this.file(name));
  }

  report(state, code = null) {
    if (this.current.state === state && this.current.code === code) return;
    this.current = { state, code };
    this.bridge.write({ type: "state", state, code });
    this.note(`state ${state}${code ? ` ${code}` : ""}`);
  }

  async send({ ref, threadId, text, group }) {
    let result;
    try {
      if (group || !this.account || !this.tokens.has(threadId)) throw new core.KenhError("no_thread");
      const msgId = await ilink.send(this.account, ilink.userId(threadId), text, this.tokens.get(threadId), this.net);
      result = { ok: true, code: null, msg_id: msgId };
    } catch (error) {
      result = { ok: false, code: codeOf(error, "send_failed") };
      this.note(`send ${result.code}`);
    }
    this.bridge.write({ type: "sent", ref, ...result });
  }

  receive(raw) {
    const { line, drop } = ilink.normalize(raw, this.account.bot_id, Date.now());
    if (drop) {
      this.note(`drop ${drop}`);
      return;
    }
    this.tokens.set(line.thread_id, typeof raw.context_token === "string" ? raw.context_token : "");
    this.bridge.message(line);
  }

  // Quét QR xong mới thay tài khoản; hết hạn hay lỗi thì tài khoản cũ còn nguyên.
  async login() {
    fs.rmSync(this.file("login-request"), { force: true });
    this.report("login_pending");
    try {
      this.account = await ilink.login((link) => this.write("qr-link.txt", link), this.net);
      this.tokens.clear();
      this.write("account.json", JSON.stringify(this.account));
    } catch (error) {
      this.report("login_required", codeOf(error, "login_failed"));
    } finally {
      fs.rmSync(this.file("qr-link.txt"), { force: true });
    }
  }

  async waitForLogin(ticks) {
    for (let tick = 0; tick < ticks && !fs.existsSync(this.file("login-request")); tick += 1) await this.sleep(TICK_MS);
  }

  async step() {
    if (fs.existsSync(this.file("login-request"))) {
      await this.login();
      return;
    }
    if (!this.account) {
      if (this.current.state !== "login_required") this.report("login_required", "no_credentials");
      await this.waitForLogin(1);
      return;
    }
    try {
      const { messages, cursor } = await ilink.updates(this.account, this.net);
      this.backoff.reset();
      this.report("online");
      for (const raw of messages) this.receive(raw);
      if (cursor !== this.account.cursor) {
        this.account.cursor = cursor;
        this.write("account.json", JSON.stringify(this.account));
      }
      if (!messages.length) await this.sleep(IDLE_MS);
    } catch (error) {
      if (error.code === "session_expired") {
        this.report("login_required", "session_expired");
        await this.waitForLogin(EXPIRED_TICKS);
      } else {
        this.report("offline", codeOf(error, "error"));
        await this.sleep(this.backoff.next());
      }
    }
  }
}

async function main(env = process.env) {
  process.umask(0o077);
  const dir = env.WECHAT_KENH_STATE || "/srv/v7/wechat-kenh";
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const bridge = new Bridge({ socketPath: env.WECHAT_KENH_SOCKET || "/run/v7-wechat-sock/kenh.sock" });
  bridge.on("note", log);
  const kenh = new Kenh({ dir, bridge });
  bridge.start();
  const quit = () => process.exit(0); // tin chưa lưu mốc thì iLink gửi lại, bộ não tự chống trùng
  process.on("SIGTERM", quit);
  process.on("SIGINT", quit);
  if (!(await sandboxed())) {
    kenh.report("sandbox_missing", "api_reachable"); // unit thiếu chặn mạng: không gọi iLink, chờ người sửa unit
    return;
  }
  const release = fs.realpathSync(RELEASE);
  setInterval(() => {
    if (fs.realpathSync(RELEASE) !== release) quit(); // bản phát hành đổi: systemd chạy lại bằng mã mới, như bộ não
  }, RELEASE_CHECK_MS);
  for (;;) await kenh.step();
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`wechat-kenh: dừng vì lỗi ${error && error.name}`);
    process.exit(1);
  });
}

module.exports = { Kenh, VERSION };
