"use strict";
// Tiến trình kênh `v7-wechat-kenh` (WECHAT-BOT-01, specs/bot-wechat.md): lấy tin chat riêng từ iLink, chuyển sang một bản riêng của
// bộ não bot Zalo qua socket Unix và gửi câu trả lời về WeChat. Cầu nối, khuôn dòng và lần thử chặn mạng dùng của kênh Zalo.
// Mỗi người hỏi quét QR một lần và có bot riêng; kênh giữ mọi bot cùng lúc, mỗi bot một file tài khoản và một vòng lấy tin.
//
//   WECHAT_KENH_SOCKET   socket của bộ não (mặc định /run/v7-wechat-sock/kenh.sock)
//   WECHAT_KENH_STATE    thư mục trạng thái 0700: account.json, account-2.json…, login-request, qr-link.txt
//                        (mặc định /srv/v7/wechat-kenh)
//
// Quét QR có hai đường: trang Nối WeChat trên web (bộ não gửi `login`, mục 8 của WECHAT-BOT-01), hay trên máy chủ: tạo file
// `<WECHAT_KENH_STATE>/login-request`; kênh ghi `qr-link.txt` (chữ phải vẽ thành QR) rồi tự xóa khi xong.
// Nhật ký chỉ có mã trạng thái, không có chữ tin, mã người hay token.

const fs = require("node:fs");
const path = require("node:path");
const core = require("../kenh/core");
const { Bridge, sandboxed } = require("../kenh/kenh");
const ilink = require("./ilink");

// Dưới 0.5.0 thì bộ não không xin ảnh (`anh_zalo.kenh_reads`): tin ảnh nhận câu "chưa đọc ảnh".
// 0.2.0 (15/12/2026): giữ nhiều tài khoản bot, mỗi người hỏi một bot.
// 0.3.0 (15/12/2026): gửi ảnh bảng (`send_image`), khai `gui_anh` trong `hello`.
// 0.4.0 (16/12/2026): ghép và bỏ từng người theo lệnh của bộ não (`login`, `logout`), khai `noi` trong `hello`, báo từng bot (`accounts`).
const VERSION = "0.4.0";
const RELEASE = "/srv/v7/auto-releases/current";
const RELEASE_CHECK_MS = 60000;
const TICK_MS = 5000;
const IDLE_MS = 1000; // nghỉ sau mỗi lượt không có tin, phòng khi iLink trả lời ngay thay vì giữ lượt chờ
const EXPIRED_MS = 600000; // hết phiên: cứ 10 phút thử lại một lần
const MAX_TOLD = 100; // bot mỗi dòng `accounts` (protocol.MAX_ACCOUNTS)
const MAX_LOGINS = 5; // lượt quét QR từ web chạy cùng lúc
const ACCOUNT_FILE = /^account(-[0-9]+)?[.]json$/;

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
    this.accounts = this.read();
    // cuộc → { account, token }: bot người đó đang nhắn và context_token của tin mới nhất, iLink cần nó để nhận câu trả lời.
    this.routes = new Map();
    this.sending = new Map(); // cuộc → lượt gửi đang chờ
    this.scanning = false;
    this.logins = new Map(); // ref → lượt quét QR từ web đang chờ ({ cancelled })
    this.loginError = null;
    this.current = { state: "connecting", code: null };
    bridge.on("connect", () => {
      bridge.write({ type: "hello", kenh_version: VERSION, own_id: null, gui_anh: true, noi: true });
      bridge.write({ type: "state", ...this.current });
      for (const job of this.logins.values()) job.cancelled = true; // bộ não vừa chạy lại không biết lượt quét cũ là của ai
      this.tellAccounts();
    });
    // Câu dài đi thành nhiều lệnh `send`: mỗi cuộc gửi lần lượt để tới đúng thứ tự, cuộc này chậm không giữ cuộc khác.
    bridge.on("command", (command) => {
      if (command.type === "login") this.pair(command.ref);
      if (command.type === "login_cancel" && this.logins.has(command.ref)) this.logins.get(command.ref).cancelled = true;
      if (command.type === "logout") this.logout(command.owner);
      if (command.type !== "send" && command.type !== "send_image") return;
      const before = this.sending.get(command.threadId) ?? Promise.resolve();
      this.sending.set(command.threadId, before.then(() => this.send(command)));
    });
  }

  file(name) {
    return path.join(this.dir, name);
  }

  write(name, text) {
    fs.writeFileSync(this.file(`${name}.new`), text, { mode: 0o600 });
    fs.renameSync(this.file(`${name}.new`), this.file(name));
  }

  // Một tài khoản bot: `saved` là phần nằm trong file `name`, còn lại chỉ ở bộ nhớ.
  open(name, saved) {
    return { name, saved, state: "connecting", code: null, backoff: new core.Backoff() };
  }

  save(account) {
    this.write(account.name, JSON.stringify(account.saved));
  }

  // File hỏng thì bỏ qua và để nguyên, các tài khoản khác vẫn chạy.
  read() {
    const accounts = [];
    for (const name of fs.readdirSync(this.dir).filter((file) => ACCOUNT_FILE.test(file))) {
      try {
        const saved = JSON.parse(fs.readFileSync(this.file(name), "utf8"));
        accounts.push(this.open(name, { ...saved, base_url: ilink.trustedBase(saved.base_url) }));
      } catch {
        this.note(`${name} unreadable`);
      }
    }
    return accounts;
  }

  freeName() {
    let name = "account.json";
    for (let n = 2; fs.existsSync(this.file(name)); n += 1) name = `account-${n}.json`;
    return name;
  }

  // Bộ não chỉ có một trạng thái cho cả kênh.
  show(state, code = null) {
    if (this.current.state === state && this.current.code === code) return;
    this.current = { state, code };
    this.bridge.write({ type: "state", state, code });
    this.note(`state ${state}${code ? ` ${code}` : ""}`);
  }

  // Gộp trạng thái các bot: còn một bot nhận tin thì kênh là `online`, kèm mã lỗi của bot đang hỏng nếu có.
  showAll() {
    const broken = this.accounts.find((account) => account.code);
    if (this.accounts.some((account) => account.state === "online")) this.show("online", broken?.code);
    else if (this.scanning || this.logins.size) this.show("login_pending");
    else if (broken) this.show(broken.state, broken.code);
    else if (!this.accounts.length) this.show("login_required", this.loginError ?? "no_credentials");
  }

  // Trạng thái một bot đổi: nhật ký ghi tên file tài khoản để biết bot nào, không ghi mã người.
  report(account, state, code = null) {
    if (account.state === state && account.code === code) return;
    Object.assign(account, { state, code });
    this.note(`${account.name} ${state}${code ? ` ${code}` : ""}`);
    this.showAll();
    this.tellAccounts();
  }

  // Trạng thái từng bot cho trang Nối WeChat; file cũ không có `owner` thì không biết của ai nên bỏ qua.
  tellAccounts() {
    const rows = this.accounts.filter((account) => account.saved.owner).slice(0, MAX_TOLD);
    this.bridge.write({ type: "accounts", accounts: rows.map(({ saved, state, code }) => ({ owner: saved.owner, state, code })) });
  }

  async send({ ref, threadId, text, image, group }) {
    let result;
    try {
      const route = this.routes.get(threadId);
      if (group || !route) throw new core.KenhError("no_thread");
      const msgId = await (image ? ilink.sendImage(route.account.saved, ilink.userId(threadId), image, route.token, this.net)
        : ilink.send(route.account.saved, ilink.userId(threadId), text, route.token, this.net));
      result = { ok: true, code: null, msg_id: msgId };
    } catch (error) {
      result = { ok: false, code: codeOf(error, "send_failed") };
      this.note(`send ${result.code}`);
    }
    this.bridge.write({ type: "sent", ref, ...result });
  }

  receive(account, raw) {
    const { line, drop } = ilink.normalize(raw, account.saved.bot_id, Date.now());
    if (drop) {
      this.note(`drop ${drop}`);
      return;
    }
    this.routes.set(line.thread_id, { account, token: typeof raw.context_token === "string" ? raw.context_token : "" });
    this.bridge.message(line);
  }

  // Quét QR xong thì thêm một bot; người đã có bot (cùng `owner`) quét lại thì bot mới thay bot cũ của họ, trong cùng file.
  adopt(saved) {
    const old = this.accounts.find((account) => account.saved.bot_id === saved.bot_id || (saved.owner && account.saved.owner === saved.owner));
    const account = this.open(old?.name ?? this.freeName(), saved);
    this.save(account);
    this.accounts = [...this.accounts.filter((other) => other !== old), account];
    this.forget(old);
    this.note(`${account.name} ${old ? "replaced" : "added"}`);
    return { account, replaced: Boolean(old) };
  }

  forget(account) {
    for (const [thread, route] of this.routes) if (route.account === account) this.routes.delete(thread);
  }

  // Bỏ một bot: thôi lấy tin (vòng `serve` tự dừng) và xóa file có token.
  drop(account) {
    this.accounts = this.accounts.filter((other) => other !== account);
    this.forget(account);
    fs.rmSync(this.file(account.name), { force: true });
    this.note(`${account.name} removed`);
  }

  // Lệnh `logout`: luôn báo lại danh sách bot, kể cả khi không còn bot nào của người đó, để bộ não thôi gửi lại.
  logout(owner) {
    for (const account of this.accounts.filter((entry) => entry.saved.owner === owner)) this.drop(account);
    this.showAll();
    this.tellAccounts();
  }

  // Lượt quét QR từ trang Nối WeChat: mã mới gửi thẳng cho bộ não, không ghi đĩa. Chỉ giữ bot mới khi bộ não đã nhận được kết quả,
  // vì chỉ bộ não biết lượt này của ai.
  async pair(ref) {
    const answer = (result) => this.bridge.write({ type: "login_done", ref, code: null, ...result });
    if (this.logins.size >= MAX_LOGINS || this.logins.has(ref)) {
      answer({ ok: false, code: "busy" });
      return;
    }
    const job = { cancelled: false };
    this.logins.set(ref, job);
    this.showAll();
    try {
      const saved = await ilink.login((link) => this.bridge.write({ type: "qr", ref, link }),
        { ...this.net, onScan: () => this.bridge.write({ type: "qr_scanned", ref }), cancelled: () => job.cancelled });
      if (!saved.owner) throw new core.KenhError("no_owner");
      const { account, replaced } = this.adopt(saved);
      if (!answer({ ok: true, owner: saved.owner }) && !replaced) this.drop(account);
      else this.serve(account);
    } catch (error) {
      const code = codeOf(error, "login_failed");
      this.note(`pair ${code}`);
      answer({ ok: false, code });
    } finally {
      this.logins.delete(ref);
      this.showAll();
      this.tellAccounts();
    }
  }

  // Quét QR bằng file `login-request` trên máy chủ. Hết hạn hay lỗi thì mọi tài khoản còn nguyên. Trả tài khoản mới, hay null.
  async login() {
    fs.rmSync(this.file("login-request"), { force: true });
    this.scanning = true;
    this.loginError = null;
    this.showAll();
    try {
      const saved = await ilink.login((link) => this.write("qr-link.txt", link), this.net);
      return this.adopt(saved).account;
    } catch (error) {
      this.loginError = codeOf(error, "login_failed");
      this.note(`login ${this.loginError}`);
      return null;
    } finally {
      fs.rmSync(this.file("qr-link.txt"), { force: true });
      this.scanning = false;
      this.showAll();
    }
  }

  // Một lượt lấy tin của một bot. Bot vừa bị thay trong lúc chờ thì thôi, không ghi đè file của bot mới.
  async poll(account) {
    try {
      const { messages, cursor } = await ilink.updates(account.saved, this.net);
      if (!this.accounts.includes(account)) return;
      account.backoff.reset();
      this.report(account, "online");
      for (const raw of messages) this.receive(account, raw);
      if (cursor !== account.saved.cursor) {
        account.saved.cursor = cursor;
        this.save(account);
      }
      if (!messages.length) await this.sleep(IDLE_MS);
    } catch (error) {
      if (!this.accounts.includes(account)) return;
      if (error.code === "session_expired") {
        this.report(account, "login_required", "session_expired");
        await this.sleep(EXPIRED_MS);
      } else {
        this.report(account, "offline", codeOf(error, "error"));
        await this.sleep(account.backoff.next());
      }
    }
  }

  async serve(account) {
    while (this.accounts.includes(account)) await this.poll(account);
  }

  // Mỗi bot một vòng riêng, nên chờ một người quét QR (tối đa 8 phút) hay một bot mất kết nối không chặn người khác.
  async run() {
    for (const account of this.accounts) this.serve(account);
    this.showAll();
    for (;;) {
      const added = fs.existsSync(this.file("login-request")) ? await this.login() : null;
      if (added) this.serve(added);
      else await this.sleep(TICK_MS);
    }
  }
}

function fail(error) {
  console.error(`wechat-kenh: dừng vì lỗi ${error && error.name}`);
  process.exit(1);
}

async function main(env = process.env) {
  process.umask(0o077);
  const dir = env.WECHAT_KENH_STATE || "/srv/v7/wechat-kenh";
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const bridge = new Bridge({ socketPath: env.WECHAT_KENH_SOCKET || "/run/v7-wechat-sock/kenh.sock", maxLine: core.MAX_PICTURE_LINE });
  bridge.on("note", log);
  const kenh = new Kenh({ dir, bridge });
  bridge.start();
  const quit = () => process.exit(0); // tin chưa lưu mốc thì iLink gửi lại, bộ não tự chống trùng
  process.on("SIGTERM", quit);
  process.on("SIGINT", quit);
  process.on("unhandledRejection", fail); // vòng của một bot hỏng ngoài dự kiến: dừng để systemd chạy lại, không chạy thiếu bot
  if (!(await sandboxed())) {
    kenh.show("sandbox_missing", "api_reachable"); // unit thiếu chặn mạng: không gọi iLink, chờ người sửa unit
    return;
  }
  const release = fs.realpathSync(RELEASE);
  setInterval(() => {
    if (fs.realpathSync(RELEASE) !== release) quit(); // bản phát hành đổi: systemd chạy lại bằng mã mới, như bộ não
  }, RELEASE_CHECK_MS);
  await kenh.run();
}

if (require.main === module) {
  main().catch(fail);
}

module.exports = { Kenh, VERSION };
