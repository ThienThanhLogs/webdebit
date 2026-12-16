"use strict";
// Gọi iLink, cổng bot của WeChat (WECHAT-BOT-01, specs/bot-wechat.md): xin QR, lấy tin mới, gửi chữ và ảnh. Khuôn gọi theo plugin
// weixin của Hermes (MIT) đang chạy trên hao. Chỉ dùng thư viện chuẩn của Node. Lỗi là `KenhError` mang mã ngắn, không kèm chữ
// tin, token hay địa chỉ.

const crypto = require("node:crypto");
const core = require("../kenh/core");

const LOGIN_BASE = "https://ilinkai.weixin.qq.com";
// Token bot chỉ gửi tới máy chủ của WeChat, kể cả khi iLink trả địa chỉ khác. Nick quốc tế được chuyển sang ilinkai.wechat.com.
const HOST = /(^|\.)(weixin\.qq|wechat)\.com$/;
const CHANNEL_VERSION = "2.2.0";
const APP_HEADERS = { "iLink-App-Id": "bot", "iLink-App-ClientVersion": String((2 << 16) | (2 << 8)) };
const CALL_MS = 15000;
const QR_CALL_MS = 35000;
// Không có tin thì cổng của Tencent cắt lượt chờ ở 15 giây bằng HTTP 524 (đo trên hao 15/12/2026), nên kênh tự dừng trước.
const POLL_MS = 14000;
const QR_MAX = 3; // số mã QR tối đa trong một lần đăng nhập
const QR_TOTAL_MS = 480000;
const RETRY_MS = 3000;
const SESSION_EXPIRED = -14;
const REFUSED = -2; // iLink từ chối tin: gửi dồn, hay context_token đã cũ
const ITEM_TEXT = 1;
const ITEM_IMAGE = 2;
const MEDIA_IMAGE = 1; // media_type của getuploadurl, khác số với ITEM_IMAGE
// Chỗ tải ảnh lên khi iLink chỉ trả `upload_param`; có `upload_full_url` thì dùng địa chỉ đó.
const CDN_BASE = "https://novac2c.cdn.weixin.qq.com/c2c";
const UPLOAD_MS = 30000;
const KIND_BY_ITEM = { 2: "image", 4: "file" };
const FROM_BOT = 2; // message_type của tin bot
const MAX_TEXT = 4001; // bộ não cắt câu hỏi ở 4000 và đánh dấu đã cắt: gửi dư một ký tự để nó biết

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Mã người dùng iLink (`<mã>@im.wechat`) ↔ mã cuộc của giao thức kênh, vốn không nhận `@`. Đổi ngược được nên không phải nhớ bảng.
function threadId(userId) {
  const thread = typeof userId === "string" && /^[\w.-]+@[\w.-]+$/.test(userId) ? userId.replace("@", ":") : "";
  return core.ID.test(thread) ? thread : null;
}

function userId(thread) {
  return thread.replace(":", "@");
}

// Địa chỉ iLink trả về: chỉ https trên máy chủ của WeChat (HOST), không cổng, không tài khoản.
function trusted(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new core.KenhError("bad_host");
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password || !HOST.test(url.hostname)) throw new core.KenhError("bad_host");
  return url;
}

function trustedBase(value) {
  return trusted(value).origin;
}

// `message_id` là số nguyên 64 bit, quá cỡ số của JS: giữ nguyên chữ số, nếu không hai tin liền nhau thành một mã.
function parseReply(text) {
  return JSON.parse(text, (key, value, context) => (key === "message_id" && typeof value === "number" ? context.source : value));
}

async function call(url, { fetchImpl, timeoutMs = CALL_MS, token, payload }) {
  const options = { headers: { ...APP_HEADERS }, redirect: "error", signal: AbortSignal.timeout(timeoutMs) };
  if (payload) {
    const uin = Buffer.from(String(crypto.randomBytes(4).readUInt32BE())).toString("base64");
    Object.assign(options.headers, { "Content-Type": "application/json", AuthorizationType: "ilink_bot_token", "X-WECHAT-UIN": uin,
      Authorization: `Bearer ${token}` });
    options.method = "POST";
    options.body = JSON.stringify({ ...payload, base_info: { channel_version: CHANNEL_VERSION } });
  }
  let response;
  let text;
  try {
    response = await fetchImpl(url, options);
    text = await response.text();
  } catch (error) {
    throw new core.KenhError(error?.name === "TimeoutError" ? "timeout" : "fetch_failed");
  }
  if (response.status === 524) throw new core.KenhError("timeout");
  if (!response.ok) throw new core.KenhError("http_error");
  try {
    const data = parseReply(text);
    if (data && typeof data === "object") return data;
  } catch {
    // rơi xuống lỗi khuôn bên dưới
  }
  throw new core.KenhError("bad_reply");
}

// Mã lỗi trong thân trả lời (HTTP vẫn 200): iLink đặt ở `ret` hay `errcode`.
function refusal(data) {
  return [data.ret, data.errcode].find((code) => code !== undefined && code !== null && code !== 0) ?? 0;
}

async function newQR(fetchImpl) {
  const data = await call(`${LOGIN_BASE}/ilink/bot/get_bot_qrcode?bot_type=3`, { fetchImpl, timeoutMs: QR_CALL_MS });
  if (typeof data.qrcode !== "string" || !data.qrcode || typeof data.qrcode_img_content !== "string" || !data.qrcode_img_content) {
    throw new core.KenhError("bad_reply");
  }
  return { code: data.qrcode, link: data.qrcode_img_content };
}

// Đăng nhập bằng QR: `saveLink` nhận chữ phải vẽ thành QR. Trả tài khoản bot mới; mã hết hạn thì xin mã khác, tối đa QR_MAX lần.
// `onScan` gọi một lần mỗi mã khi điện thoại đã quét mà chưa xác nhận; `cancelled` trả true thì bỏ lượt (lỗi `cancelled`).
async function login(saveLink, { fetchImpl = globalThis.fetch, sleep = delay, now = Date.now, onScan = () => {}, cancelled = () => false } = {}) {
  const deadline = now() + QR_TOTAL_MS;
  for (let round = 0; round < QR_MAX; round += 1) {
    const qr = await newQR(fetchImpl);
    saveLink(qr.link);
    let base = LOGIN_BASE;
    let status = "wait";
    let scanned = false;
    while (status !== "expired") {
      if (now() >= deadline) throw new core.KenhError("qr_expired");
      let data;
      try {
        data = await call(`${base}/ilink/bot/get_qrcode_status?qrcode=${encodeURIComponent(qr.code)}`, { fetchImpl, timeoutMs: QR_CALL_MS });
      } catch (error) {
        if (error.code !== "timeout" && error.code !== "fetch_failed") throw error;
        data = { status: "wait" };
      }
      if (cancelled()) throw new core.KenhError("cancelled");
      status = data.status;
      if (!scanned && (status === "scaned" || status === "scaned_but_redirect")) {
        scanned = true;
        onScan();
      }
      if (status === "confirmed") {
        if (!data.ilink_bot_id || !data.bot_token) throw new core.KenhError("bad_reply");
        return { bot_id: String(data.ilink_bot_id), token: String(data.bot_token), base_url: trustedBase(data.baseurl || LOGIN_BASE),
          owner: threadId(data.ilink_user_id), cursor: "" };
      }
      if (status === "scaned_but_redirect" && data.redirect_host) base = trustedBase(`https://${data.redirect_host}`);
      await sleep(1000);
    }
  }
  throw new core.KenhError("qr_expired");
}

// Tin mới từ mốc `account.cursor`. Người gọi xử lý xong tin rồi mới lưu mốc mới, để lỗi giữa chừng thì iLink gửi lại.
async function updates(account, { fetchImpl = globalThis.fetch } = {}) {
  let data;
  try {
    data = await call(`${account.base_url}/ilink/bot/getupdates`, { fetchImpl, timeoutMs: POLL_MS, token: account.token,
      payload: { get_updates_buf: account.cursor } });
  } catch (error) {
    if (error.code === "timeout") return { messages: [], cursor: account.cursor };
    throw error;
  }
  check(refusal(data));
  return { messages: Array.isArray(data.msgs) ? data.msgs : [], cursor: typeof data.get_updates_buf === "string" && data.get_updates_buf
    ? data.get_updates_buf : account.cursor };
}

// Mã từ chối của iLink mà thử lại không ích gì.
function check(code) {
  if (code === SESSION_EXPIRED) throw new core.KenhError("session_expired");
  if (code) throw new core.KenhError("ilink_error");
}

// Gửi một tin, trả mã tin do kênh đặt. iLink từ chối (-2) là chắc chắn chưa gửi: chờ rồi thử lại một lần, bỏ context_token.
// Quá giờ hay đứt mạng thì không biết tin đã tới chưa, nên không gửi lại.
async function deliver(account, to, item, contextToken, { fetchImpl = globalThis.fetch, sleep = delay } = {}) {
  const clientId = `webdebit-${crypto.randomUUID()}`;
  for (const token of contextToken ? [contextToken, null] : [null]) {
    const msg = { from_user_id: "", to_user_id: to, client_id: clientId, message_type: FROM_BOT, message_state: 2,
      item_list: [item], ...(token ? { context_token: token } : {}) };
    const code = refusal(await call(`${account.base_url}/ilink/bot/sendmessage`, { fetchImpl, token: account.token, payload: { msg } }));
    if (!code) return clientId;
    if (code !== REFUSED) check(code);
    if (token) await sleep(RETRY_MS);
  }
  throw new core.KenhError("refused");
}

function send(account, to, text, contextToken, net) {
  return deliver(account, to, { type: ITEM_TEXT, text_item: { text } }, contextToken, net);
}

// Tải một ảnh lên CDN của WeChat: mã hóa AES-128-ECB bằng khóa dùng một lần, xin chỗ, rồi gửi phần đã mã hóa. Token của bot chỉ đi
// tới iLink, không tới CDN. Trả phần `image_item` trỏ tới ảnh.
async function upload(account, to, image, { fetchImpl = globalThis.fetch } = {}) {
  const key = crypto.randomBytes(16);
  const filekey = crypto.randomBytes(16).toString("hex");
  const cipher = crypto.createCipheriv("aes-128-ecb", key, null);
  const body = Buffer.concat([cipher.update(image), cipher.final()]);
  const data = await call(`${account.base_url}/ilink/bot/getuploadurl`, { fetchImpl, token: account.token, payload: {
    filekey, media_type: MEDIA_IMAGE, to_user_id: to, rawsize: image.length, rawfilemd5: crypto.createHash("md5").update(image).digest("hex"),
    filesize: body.length, no_need_thumb: true, aeskey: key.toString("hex") } });
  check(refusal(data));
  if (!data.upload_full_url && !data.upload_param) throw new core.KenhError("bad_reply");
  const url = trusted(data.upload_full_url
    || `${CDN_BASE}/upload?encrypted_query_param=${encodeURIComponent(data.upload_param)}&filekey=${filekey}`);
  let response;
  try {
    response = await fetchImpl(url.href, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body, redirect: "error",
      signal: AbortSignal.timeout(UPLOAD_MS) });
  } catch {
    throw new core.KenhError("upload_failed");
  }
  const param = response.ok ? response.headers.get("x-encrypted-param") : null;
  if (!param) throw new core.KenhError("upload_failed");
  // iLink đợi khóa là base64 của chuỗi hex, không phải base64 của byte: sai thì ảnh hiện thành ô xám.
  const aesKey = Buffer.from(key.toString("hex")).toString("base64");
  return { type: ITEM_IMAGE, image_item: { media: { encrypt_query_param: param, aes_key: aesKey, encrypt_type: 1 }, mid_size: body.length } };
}

async function sendImage(account, to, image, contextToken, net) {
  return deliver(account, to, await upload(account, to, image, net), contextToken, net);
}

// Tin iLink → dòng `message` của giao thức kênh (zalo_bot/protocol.py), hoặc { drop: lý do }. Chỉ chat riêng; tin không có chữ đi
// lên với `kind` để bộ não trả câu cố định.
function normalize(raw, botId, nowMs) {
  if (!raw || typeof raw !== "object") return { drop: "shape" };
  if (raw.from_user_id === botId || raw.message_type === FROM_BOT) return { drop: "self" };
  if (raw.group_id || raw.room_id || raw.chat_room_id) return { drop: "group" };
  const thread = threadId(raw.from_user_id);
  const msgId = String(raw.message_id ?? "");
  if (!thread || !core.ID.test(msgId)) return { drop: "bad_id" };
  const items = Array.isArray(raw.item_list) ? raw.item_list : [];
  const text = items.find((item) => item?.type === ITEM_TEXT)?.text_item?.text;
  const hasText = typeof text === "string" && text.trim() !== "";
  if (!hasText && !items.length) return { drop: "empty" };
  const ts = Number.isSafeInteger(raw.create_time_ms) && raw.create_time_ms > 0 ? raw.create_time_ms : nowMs;
  return { line: { type: "message", msg_id: msgId, thread_id: thread, from_id: thread, ts, kind: hasText ? "text" : KIND_BY_ITEM[items[0]?.type] || "other",
    text: hasText ? [...text].slice(0, MAX_TEXT).join("") : null } };
}

module.exports = { LOGIN_BASE, POLL_MS, delay, threadId, userId, trustedBase, login, updates, send, sendImage, normalize };
