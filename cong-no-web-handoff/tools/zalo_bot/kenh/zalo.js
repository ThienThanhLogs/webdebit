"use strict";
// Phiên zca-js của nick phụ (ZALO-BOT-01 Phần 1): đăng nhập bằng file đã lưu, quét QR khi được yêu cầu, nghe tin chat riêng,
// gửi tin và báo đang gõ, tự nối lại khi rớt mạng, dừng khi bị phiên khác đá. Rút từ mã zca-js 2.3.0 và zalo-agent-cli:
// - tắt `checkUpdate` (gọi npm registry mỗi lần đăng nhập) và `logging` (in uid, tên ra stdout);
// - luôn gắn handler `error` cho listener, thiếu là Node chết;
// - không dùng lại Listener cũ: rớt thì đăng nhập lại bằng file đã lưu để có API mới (zca-js PR #387);
// - tự nối lại theo Backoff, vì `retryOnClose` của zca-js không thử lại mã 1006 và không đặt lại bộ đếm (PR #371);
// - vẫn nối mà đứng tin lâu bất thường thì đăng nhập lại một lần; tới khi có tin thì báo `online` kèm mã `no_messages`;
// - mã QR hết hạn sau 100 giây; có callback thì phải gọi retry()/abort(), không thì promise treo;
// - tự ghi ảnh QR (0600) vào thư mục trạng thái thay vì để zca-js ghi `qr.png` ở thư mục làm việc.
// `zca` là module zca-js (test truyền module giả), nên file này không tự import zca-js.

const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const core = require("./core");

const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0"; // mặc định của zca-js
const QR_ATTEMPTS = 3; // 3 mã QR liền, mỗi mã sống 100 giây
const LOGIN_TRIES = 3; // đăng nhập bằng file lỗi 3 lần liền thì coi như phải quét QR lại
const REFRESH_PAUSE = 5000; // nghỉ giữa lúc đóng phiên cũ và đăng nhập lại (zca-js #331: đóng không sạch thì bị đá)
const CLOSE_CODE = { 1000: "closed_rapidly", 1006: "abnormal_closure", 3000: "duplicate_connection", 3003: "kick_connection" };
const INFO_BATCH = 50; // nhóm mỗi lần gọi getGroupInfo khi lấy danh sách nhóm cho trang Bot Zalo

function writePrivate(file, data, encoding) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, data, { encoding, mode: 0o600 });
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, file);
}

class ZaloSession extends EventEmitter {
  constructor({ zca, stateDir, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout, random = Math.random,
    fetchImpl = globalThis.fetch }) {
    super();
    Object.assign(this, { zca, stateDir, now, setTimer, clearTimer, fetchImpl });
    this.credentialsFile = path.join(stateDir, "credentials.json");
    this.qrFile = path.join(stateDir, "qr.png");
    this.state = "connecting";
    this.code = null;
    this.api = null;
    this.ownId = null;
    this.connectedAt = 0;
    this.lastMessageAt = 0;
    this.idleRefreshed = false; // đã tự đăng nhập lại vì đứng tin, chưa thấy tin nào từ đó
    this.loginFailures = 0;
    this.timer = null;
    this.stopped = false;
    this.backoff = new core.Backoff({ random });
    this.judge = new core.CloseJudge();
    this.recent = new core.Recent();
  }

  setState(state, code = null) {
    if (state === this.state && code === this.code) return;
    this.state = state;
    this.code = code;
    this.emit("state", state, code);
  }

  newZalo() {
    return new this.zca.Zalo({ selfListen: false, checkUpdate: false, logging: false });
  }

  readCredentials() {
    const data = JSON.parse(fs.readFileSync(this.credentialsFile, "utf8"));
    if (!data || typeof data.imei !== "string" || !Array.isArray(data.cookie) || typeof data.userAgent !== "string") {
      throw new Error("credentials shape");
    }
    return data;
  }

  async start() {
    if (!fs.existsSync(this.credentialsFile)) {
      this.setState("login_required", "no_credentials");
      return;
    }
    await this.login();
  }

  async login() {
    this.clearRetry();
    if (this.stopped) return;
    this.setState("connecting");
    let api;
    try {
      api = await this.newZalo().login(this.readCredentials());
    } catch {
      this.loginFailures += 1;
      if (this.loginFailures >= LOGIN_TRIES) {
        this.setState("login_required", "login_failed");
      } else {
        this.setState("offline", "login_retry");
        this.retryLater(this.backoff.next());
      }
      return;
    }
    this.loginFailures = 0;
    this.attach(api);
  }

  attach(api) {
    if (this.stopped) return;
    this.api = api;
    this.ownId = String(api.getOwnId());
    this.emit("identity"); // kênh gửi lại `hello` có own_id: bộ não cần uid để biết tin nhóm nào nhắc tên hay trích tin bot
    const listener = api.listener;
    listener.on("error", () => this.emit("note", "listener_error"));
    listener.on("connected", () => {
      if (this.api !== api) return;
      this.connectedAt = this.now();
      this.backoff.reset();
      this.setState("online", this.idleRefreshed ? "no_messages" : null);
    });
    listener.on("message", (message) => {
      if (this.api === api) this.onMessage(message);
    });
    listener.on("closed", (code) => {
      if (this.api === api) this.onClosed(Number(code));
    });
    listener.start();
  }

  onMessage(message) {
    this.lastMessageAt = this.now(); // tin nào cũng tính, cả tin kênh bỏ: có tin về là phiên còn sống
    this.idleRefreshed = false;
    if (this.state === "online") this.setState("online");
    this.emit("raw", message); // giay.js chọn tin hai nhóm bảo hiểm và booking
    const result = core.normalize(message);
    if (result.drop) {
      this.emit("note", `drop_${result.drop}`);
      return;
    }
    this.recent.add(result.line.msg_id, message.data);
    this.emit("message", result.line);
  }

  onClosed(code) {
    this.api = null;
    if (this.stopped) return;
    const uptime = this.connectedAt ? this.now() - this.connectedAt : 0;
    this.connectedAt = 0;
    const reason = CLOSE_CODE[code] || "closed";
    if (this.judge.judge(code, uptime, this.now()) === "kicked") {
      this.setState("kicked", reason); // không tự nối: cần người xem ai đang dùng nick phụ, rồi quét QR lại
      return;
    }
    this.setState("offline", reason);
    this.retryLater(this.backoff.next());
  }

  retryLater(delay) {
    this.clearRetry();
    this.timer = this.setTimer(() => {
      this.timer = null;
      return this.login(); // setTimeout bỏ qua giá trị trả về; test chờ được lượt đăng nhập
    }, delay);
  }

  clearRetry() {
    if (this.timer) this.clearTimer(this.timer);
    this.timer = null;
  }

  closeApi() {
    const api = this.api;
    this.api = null; // handler `closed` của API cũ thấy không còn là API hiện tại nên bỏ qua
    if (!api) return;
    try {
      api.listener.stop();
    } catch {
      // listener đã đóng
    }
  }

  // Đăng nhập lại có chủ đích (mỗi ngày một lần): người dùng zca-js thấy listener để lâu thì không nhận tin nữa (#153, #198).
  refresh(code = "daily_refresh") {
    if (this.stopped || this.state !== "online") return false;
    this.idleRefreshed = code === "idle_refresh";
    this.closeApi();
    this.setState("connecting", code);
    this.retryLater(REFRESH_PAUSE);
    return true;
  }

  // Đứng tin khi vẫn `online` (`core.idleTooLong`): đăng nhập lại đúng một lần. Vẫn không có tin thì máy canh báo theo mã
  // `no_messages`, kênh không thử tiếp (nick làm việc: đăng nhập dồn dập dễ bị Zalo khóa); lượt hằng ngày bắt đầu lại từ đầu.
  checkIdle() {
    if (this.idleRefreshed || !core.idleTooLong(Math.max(this.lastMessageAt, this.connectedAt), this.now())) return false;
    return this.refresh("idle_refresh");
  }

  // Nhận yêu cầu quét QR khi không có phiên đang nhận tin: `online` mà đứng tin sau khi đã tự đăng nhập lại thì vẫn cho quét.
  wantsQR() {
    return this.state !== "login_pending" && (this.state !== "online" || this.idleRefreshed);
  }

  // Quét QR: chỉ chạy khi có yêu cầu (file `login-request`), ghi ảnh QR cho người dùng quét bằng app Zalo của nick phụ.
  async loginQR() {
    if (this.stopped) return false;
    this.clearRetry();
    this.closeApi();
    this.setState("login_pending");
    const types = this.zca.LoginQRCallbackEventType;
    let shown = 0;
    let api;
    try {
      api = await this.newZalo().loginQR({ userAgent: USER_AGENT }, (event) => {
        if (event.type === types.QRCodeGenerated) {
          shown += 1;
          writePrivate(this.qrFile, event.data.image, "base64");
          this.emit("note", "qr_ready");
        } else if (event.type === types.QRCodeExpired) {
          if (shown < QR_ATTEMPTS) event.actions.retry();
          else event.actions.abort();
        } else if (event.type === types.QRCodeDeclined) {
          event.actions.abort();
        }
      });
    } catch {
      api = null;
    }
    fs.rmSync(this.qrFile, { force: true });
    if (!api || this.stopped) {
      this.setState("login_required", "qr_not_scanned");
      return false;
    }
    this.idleRefreshed = false; // phiên mới: đếm đứng tin lại từ đầu
    const ctx = api.getContext();
    const credentials = { imei: ctx.imei, cookie: ctx.cookie.toJSON().cookies, userAgent: ctx.userAgent, language: ctx.language };
    writePrivate(this.credentialsFile, JSON.stringify(credentials), "utf8");
    this.judge.reset();
    this.loginFailures = 0;
    this.setState("connecting", "qr_scanned");
    this.attach(api);
    return true;
  }

  threadType(group) {
    return group ? this.zca.ThreadType.Group : this.zca.ThreadType.User;
  }

  async send(threadId, text, quoteMsgId, group = false) {
    if (!this.api || this.state !== "online") return { ok: false, code: "not_online" };
    const quote = this.recent.get(quoteMsgId);
    try {
      const result = await this.api.sendMessage(quote ? { msg: text, quote } : { msg: text }, threadId, this.threadType(group));
      // 0.5.0: mã tin vừa gửi (SendMessageResponse.message.msgId), để bộ não biết tin nào trích lại tin của bot.
      const msgId = String(result?.message?.msgId ?? "");
      return core.ID.test(msgId) ? { ok: true, code: null, msgId } : { ok: true, code: null };
    } catch {
      return { ok: false, code: "zalo_error" };
    }
  }

  // Tên một nhóm cho trang Bot Zalo (getGroupInfo của zca-js); lỗi hay không có thì null, không đổi trạng thái phiên.
  async groupName(groupId) {
    if (!this.api || this.state !== "online") return null;
    try {
      const info = await this.api.getGroupInfo(groupId);
      return core.nameOf(info?.gridInfoMap?.[groupId]?.name);
    } catch {
      this.emit("note", "group_name_failed");
      return null;
    }
  }

  // Mọi nhóm nick đang ở, kèm tên và số thành viên, cho trang Bot Zalo chọn nhóm: getAllGroups lấy mã, getGroupInfo lấy tên
  // theo lô INFO_BATCH. Lỗi hay chưa online thì null; không đổi trạng thái phiên.
  async listGroups() {
    if (!this.api || this.state !== "online") return null;
    try {
      const all = await this.api.getAllGroups();
      const ids = Object.keys(all?.gridVerMap ?? {}).filter((id) => core.ID.test(id)).slice(0, core.MAX_GROUPS);
      const groups = [];
      for (let start = 0; start < ids.length; start += INFO_BATCH) {
        const batch = ids.slice(start, start + INFO_BATCH);
        const info = await this.api.getGroupInfo(batch);
        for (const id of batch) {
          const item = info?.gridInfoMap?.[id];
          const members = Number.isSafeInteger(item?.totalMember) && item.totalMember >= 0 ? item.totalMember : null;
          groups.push({ thread_id: id, name: core.nameOf(item?.name), members });
        }
      }
      return groups;
    } catch {
      this.emit("note", "list_groups_failed");
      return null;
    }
  }

  // Ảnh của một tin vừa chuyển lên bộ não (bộ não xin bằng `fetch_image`): tải từ CDN Zalo vào RAM, trả base64; không ghi đĩa.
  async image(msgId) {
    const url = core.imageUrl(this.recent.get(msgId));
    if (!url) return { ok: false, code: "no_image" };
    let body;
    try {
      body = await core.download(url, { fetchImpl: this.fetchImpl });
    } catch (error) {
      return { ok: false, code: error instanceof core.KenhError ? error.code : "fetch_failed" };
    }
    if (!core.isImage(body)) return { ok: false, code: "not_image" };
    return { ok: true, du_lieu: body.toString("base64") };
  }

  async typing(threadId, group = false) {
    if (!this.api || this.state !== "online") return;
    try {
      await this.api.sendTypingEvent(threadId, this.threadType(group));
    } catch {
      // chỉ là báo đang gõ
    }
  }

  stop() {
    this.stopped = true;
    this.clearRetry();
    this.closeApi();
  }
}

module.exports = { ZaloSession, USER_AGENT, QR_ATTEMPTS, LOGIN_TRIES, CLOSE_CODE };
