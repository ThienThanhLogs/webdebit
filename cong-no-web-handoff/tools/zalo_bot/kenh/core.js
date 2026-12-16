"use strict";
// Phần thuần của tiến trình kênh (ZALO-BOT-01, specs/zalo-bot.md Phần 1): chuyển tin zca-js thành dòng giao thức, kiểm lệnh
// bộ não gửi xuống, tách dòng socket, nhịp chờ nối lại, nhận ra bị phiên khác đá. Không mở socket, không gọi zca-js, nên test
// chạy trên mọi máy. Khuôn dòng phải khớp `zalo_bot/protocol.py`.

const PROTOCOL_VERSION = 1;
const MAX_LINE = 16384;
const MAX_TEXT_OUT = 2000;
const ID = /^[0-9A-Za-z_.:-]{1,64}$/;
const CODE = /^[a-z_]{1,40}$/;
const MAX_NAME = 100; // tên người gửi, tên nhóm gửi lên bộ não (trang Bot Zalo): dài hơn thì cắt
const MAX_GROUPS = 500; // nhóm tối đa trong danh sách gửi lên trang Bot Zalo
const GROUP_PAGE = 20; // nhóm mỗi dòng `groups`: 20 × ~500 byte (tên 100 ký tự UTF-8) vẫn dưới MAX_LINE của bộ não
const MAX_TEXT_IN = 4000; // bộ não cắt câu hỏi ở đây; nhắc tên nằm quá chỗ này thì không gửi (protocol.py kiểm pos, len)
const MAX_MENTIONS = 20;
const MAX_IMAGE_BYTES = 1500000; // = doc_anh.MAX_BYTES của bộ não; ảnh lớn hơn thì không tải hết, báo too_big
const IMAGE_TIMEOUT_MS = 15000;
const MAX_PICTURE_B64 = 2000000; // ảnh bảng bộ não gửi đi (`send_image`), = protocol.MAX_IMAGE_B64
const MAX_PICTURE_LINE = MAX_PICTURE_B64 + 1024; // trần dòng của kênh nhận `send_image`
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
// Ảnh trong tin Zalo nằm trên CDN của Zalo; kênh chỉ tải từ các host này, qua https, không theo chuyển hướng.
const IMAGE_HOST = /(^|\.)(zdn\.vn|zadn\.vn)$/;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const MAX_HOPS = 4; // tệp Zalo chuyển hướng hai lần (đo 16/12/2026)
const THREAD_USER = 0; // ThreadType.User của zca-js (models/Enum.ts)
const THREAD_GROUP = 1; // ThreadType.Group: tin nhóm chuyển lên bộ não kèm `thread_type`, bộ não chỉ trả lời nhóm trong danh sách
// msgType của zca-js (utils.ts): chữ là "webchat" với content là chuỗi; còn lại content là object.
const KIND_BY_MSG_TYPE = { "chat.photo": "image", "chat.sticker": "sticker", "share.file": "file" };

function kindOf(data) {
  if (typeof data.content === "string") return "text";
  return KIND_BY_MSG_TYPE[data.msgType] || "other";
}

// Tin zca-js → dòng `message` của giao thức, hoặc { drop: lý do }. Mã tin là số lớn (json-bigint) nên đổi sang chuỗi trước.
// Tin nhóm (ZALO-BOT-01 Q8 sửa đổi 11/12/2026) đi lên kèm `thread_type: "group"`: thread là mã nhóm, from là người nhắn. Kênh
// không đọc được danh sách nhóm (file của bộ não), nên bộ não bỏ nhóm không có trong danh sách và không ghi chữ của tin đó.
function normalize(message) {
  if (!message || typeof message !== "object" || !message.data || typeof message.data !== "object") return { drop: "shape" };
  if (message.isSelf) return { drop: "self" };
  const group = message.type === THREAD_GROUP;
  if (!group && message.type !== THREAD_USER) return { drop: "thread_type" };
  const data = message.data;
  const msgId = String(data.msgId ?? "");
  const threadId = String(message.threadId ?? "");
  const fromId = String(data.uidFrom ?? "");
  if (!ID.test(msgId) || !ID.test(threadId) || !ID.test(fromId)) return { drop: "bad_id" };
  if (!group && threadId !== fromId) return { drop: "not_private" };
  const ts = Number(data.ts);
  if (!Number.isSafeInteger(ts) || ts <= 0) return { drop: "bad_ts" };
  const kind = kindOf(data);
  const text = kind === "text" ? data.content : kind === "image" ? captionOf(data.content) : null;
  if (kind === "text" && !text.trim()) return { drop: "empty" };
  const line = { v: PROTOCOL_VERSION, type: "message", msg_id: msgId, thread_id: threadId, from_id: fromId, ts, kind, text };
  const fromName = nameOf(data.dName);
  if (fromName) line.from_name = fromName;
  // 0.5.0: người được nhắc tên và tin được trích, để bộ não biết tin nhóm nào gọi thẳng bot.
  const mentions = mentionsOf(data.mentions, text);
  if (mentions.length) line.mentions = mentions;
  const quote = quoteOf(data.quote);
  if (quote) line.quote = quote;
  return { line: group ? { ...line, thread_type: "group" } : line };
}

// Tin được trích (`quote` của zca-js) → `{owner_id, msg_id?}`: người viết tin đó và mã tin (`globalMsgId`, cùng loại mã với
// `msg_id` của dòng message). Không có hay uid sai khuôn thì null.
function quoteOf(quote) {
  if (!quote || typeof quote !== "object") return null;
  const ownerId = String(quote.ownerId ?? "");
  if (!ID.test(ownerId)) return null;
  const msgId = String(quote.globalMsgId ?? "");
  return ID.test(msgId) ? { owner_id: ownerId, msg_id: msgId } : { owner_id: ownerId };
}

// Chú thích ảnh (tin chat.photo: `content.title`); không có thì null.
function captionOf(content) {
  const title = content && typeof content === "object" ? content.title : null;
  return typeof title === "string" && title.trim() ? title : null;
}

// Nhắc tên của zca-js (`{uid, pos, len, type}`, vị trí theo đơn vị UTF-16 của JS) → `{uid, pos, len}` theo ký tự Unicode, như
// cách Python đếm chuỗi. Dòng sai khuôn, nằm ngoài chữ hay quá MAX_TEXT_IN thì bỏ dòng đó; tối đa MAX_MENTIONS.
function mentionsOf(rows, text) {
  if (!text || !Array.isArray(rows)) return [];
  const out = [];
  for (const row of rows) {
    if (out.length >= MAX_MENTIONS) break;
    const uid = String(row?.uid ?? "");
    const { pos, len } = row ?? {};
    if (!ID.test(uid) || !Number.isSafeInteger(pos) || !Number.isSafeInteger(len) || pos < 0 || len < 0 || pos + len > text.length) continue;
    const start = [...text.slice(0, pos)].length;
    const length = [...text.slice(pos, pos + len)].length;
    if (start + length <= MAX_TEXT_IN) out.push({ uid, pos: start, len: length });
  }
  return out;
}

// Địa chỉ được phép tải: https trên một host của `hosts`, không cổng, không tài khoản; khác thì null.
function cdnUrl(value, hosts, base) {
  let url;
  try {
    url = new URL(value, base);
  } catch {
    return null;
  }
  const plain = url.protocol === "https:" && !url.port && !url.username && !url.password;
  return plain && hosts.test(url.hostname) ? url.href : null;
}

// Địa chỉ ảnh của một tin ảnh đã nhận (dữ liệu zca-js giữ ở Recent), chỉ trên CDN ảnh của Zalo.
function imageUrl(data) {
  if (!data || data.msgType !== "chat.photo" || !data.content || typeof data.content.href !== "string") return null;
  return cdnUrl(data.content.href, IMAGE_HOST);
}

// Byte đầu của ảnh JPEG, PNG hay WebP (loại Anthropic đọc được); khác thì false.
function isImage(body) {
  if (!Buffer.isBuffer(body) || body.length < 12) return false;
  const jpeg = body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff;
  const png = body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const webp = body.subarray(0, 4).toString("latin1") === "RIFF" && body.subarray(8, 12).toString("latin1") === "WEBP";
  return jpeg || png || webp;
}

class KenhError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

// Gọi một địa chỉ. Có `hosts` thì theo chuyển hướng, mỗi chặng phải lại là địa chỉ được phép; không có thì chuyển hướng là lỗi.
async function request(url, { fetchImpl, timeoutMs, hosts }) {
  const signal = AbortSignal.timeout(timeoutMs);
  let at = url;
  for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
    let response;
    try {
      response = await fetchImpl(at, { redirect: hosts ? "manual" : "error", signal });
    } catch {
      throw new KenhError("fetch_failed");
    }
    if (!hosts || !REDIRECTS.has(response.status)) return response;
    await response.body?.cancel?.();
    at = cdnUrl(response.headers.get("location") ?? "", hosts, at);
    if (!at) break;
  }
  throw new KenhError("bad_redirect");
}

// Tải một ảnh hay tệp vào RAM (không ghi đĩa): quá giờ, chuyển hướng lạ, mã HTTP lỗi hay lớn hơn `limit` thì ném KenhError có mã ngắn.
async function download(url, { fetchImpl = globalThis.fetch, limit = MAX_IMAGE_BYTES, timeoutMs = IMAGE_TIMEOUT_MS, hosts = null } = {}) {
  const response = await request(url, { fetchImpl, timeoutMs, hosts });
  if (!response.ok) throw new KenhError("http_error");
  if (Number(response.headers?.get?.("content-length")) > limit) throw new KenhError("too_big");
  const chunks = [];
  let total = 0;
  try {
    for await (const chunk of response.body) {
      total += chunk.length;
      if (total > limit) throw new KenhError("too_big");
      chunks.push(Buffer.from(chunk));
    }
  } catch (error) {
    throw error instanceof KenhError ? error : new KenhError("fetch_failed");
  }
  return Buffer.concat(chunks);
}

// Tên Zalo đặt (tên người gửi `dName`, tên nhóm): chuỗi bỏ khoảng trắng hai đầu, cắt MAX_NAME; khác thì null.
function nameOf(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  return value.trim().slice(0, MAX_NAME);
}

function encode(payload) {
  return `${JSON.stringify({ v: PROTOCOL_VERSION, ...payload })}\n`;
}

// Ảnh bảng trong lệnh `send_image` (WECHAT-BOT-01 mục 7): base64 của một ảnh thật, khác thì null.
function pictureOf(value) {
  if (typeof value !== "string" || value.length > MAX_PICTURE_B64 || !B64.test(value)) return null;
  const body = Buffer.from(value, "base64");
  return isImage(body) ? body : null;
}

// Một dòng bộ não gửi → lệnh đã kiểm, hoặc { drop: lý do }. Kênh không làm gì ngoài gửi tin và báo đang gõ.
function parseCommand(raw) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { drop: "bad_json" };
  }
  if (!data || typeof data !== "object" || data.v !== PROTOCOL_VERSION) return { drop: "bad_version" };
  if (data.type === "list_groups") return { command: { type: "list_groups" } };   // trang Bot Zalo: mọi nhóm nick đang ở
  if (data.type === "fetch_image") {   // 0.5.0: bộ não xin ảnh của một tin đã chuyển lên
    if (typeof data.msg_id !== "string" || !ID.test(data.msg_id)) return { drop: "bad_msg_id" };
    return { command: { type: "fetch_image", msgId: data.msg_id } };
  }
  // Nối WeChat từ web (WECHAT-BOT-01 mục 8): bộ não chỉ gửi cho kênh đã khai `noi` trong `hello`.
  if (data.type === "login" || data.type === "login_cancel") {
    return typeof data.ref === "string" && ID.test(data.ref) ? { command: { type: data.type, ref: data.ref } } : { drop: "bad_ref" };
  }
  if (data.type === "logout") {
    return typeof data.owner === "string" && ID.test(data.owner) ? { command: { type: "logout", owner: data.owner } } : { drop: "bad_owner" };
  }
  if (typeof data.thread_id !== "string" || !ID.test(data.thread_id)) return { drop: "bad_thread_id" };
  const threadType = data.thread_type ?? "user";
  if (threadType !== "user" && threadType !== "group") return { drop: "bad_thread_type" };
  const group = threadType === "group";
  if (data.type === "typing") return { command: { type: "typing", threadId: data.thread_id, group } };
  if (data.type === "group_name") return { command: { type: "group_name", threadId: data.thread_id } };
  if (data.type !== "send" && data.type !== "send_image") return { drop: "bad_type" };
  if (typeof data.ref !== "string" || !ID.test(data.ref)) return { drop: "bad_ref" };
  if (data.type === "send_image") {
    const image = pictureOf(data.du_lieu);
    return image ? { command: { type: "send_image", ref: data.ref, threadId: data.thread_id, image, group } } : { drop: "bad_image" };
  }
  if (typeof data.text !== "string" || !data.text || data.text.length > MAX_TEXT_OUT) return { drop: "bad_text" };
  const quote = data.quote_msg_id;
  if (quote !== null && quote !== undefined && (typeof quote !== "string" || !ID.test(quote))) return { drop: "bad_quote" };
  return { command: { type: "send", ref: data.ref, threadId: data.thread_id, text: data.text, quoteMsgId: quote || null, group } };
}

// Gom dữ liệu socket thành dòng; dòng dài quá MAX_LINE bị bỏ cả dòng (đếm qua `dropped`).
class LineBuffer {
  constructor(limit = MAX_LINE) {
    this.limit = limit;
    this.rest = "";
    this.skipping = false;
    this.dropped = 0;
  }

  push(chunk) {
    const lines = [];
    let text = this.rest + chunk;
    let at;
    while ((at = text.indexOf("\n")) >= 0) {
      const piece = text.slice(0, at);
      text = text.slice(at + 1);
      if (this.skipping || piece.length > this.limit) {
        this.dropped += 1;
        this.skipping = false;
      } else if (piece.trim()) {
        lines.push(piece);
      }
    }
    if (text.length > this.limit) {
      this.skipping = true;
      text = "";
    }
    this.rest = text;
    return lines;
  }
}

// Chờ trước khi nối lại: 5 giây, gấp đôi tới 5 phút, lệch ngẫu nhiên ±20% (cách zalo-agent-cli dùng cho MCP).
class Backoff {
  constructor({ base = 5000, max = 300000, random = Math.random } = {}) {
    Object.assign(this, { base, max, random, attempt: 0 });
  }

  next() {
    const plain = Math.min(this.base * 2 ** this.attempt, this.max);
    this.attempt += 1;
    return Math.round(plain * (0.8 + 0.4 * this.random()));
  }

  reset() {
    this.attempt = 0;
  }
}

// Bị phiên khác đá: zca-js báo 3000 (có kết nối khác) hay 3003 (đăng nhập nơi khác); zalo-agent-cli thấy bị Zalo Web giành phiên
// lại chỉ là 1000 nên đếm lần đóng sớm (nối chưa tới 60 giây): 3 lần trong 10 phút thì coi là bị đá, thôi tự nối để không giành
// phiên qua lại với người đang dùng nick phụ.
const KICK_CODES = new Set([3000, 3003]);

class CloseJudge {
  constructor({ rapidMs = 60000, windowMs = 600000, limit = 3 } = {}) {
    Object.assign(this, { rapidMs, windowMs, limit, rapid: [] });
  }

  judge(code, uptimeMs, now) {
    if (KICK_CODES.has(code)) return "kicked";
    if (uptimeMs < this.rapidMs) {
      this.rapid = this.rapid.filter((at) => now - at < this.windowMs);
      this.rapid.push(now);
      if (this.rapid.length >= this.limit) return "kicked";
    }
    return "retry";
  }

  reset() {
    this.rapid = [];
  }
}

// Giữ dữ liệu tin gần đây để trả lời có trích (zca-js cần cả object tin trong `quote`).
class Recent {
  constructor(limit = 200) {
    this.limit = limit;
    this.items = new Map();
  }

  add(msgId, data) {
    this.items.delete(msgId);
    this.items.set(msgId, data);
    if (this.items.size > this.limit) this.items.delete(this.items.keys().next().value);
  }

  get(msgId) {
    return msgId ? this.items.get(msgId) || null : null;
  }
}

// Giờ Việt Nam (UTC+7, không đổi giờ mùa hè) cho lịch đăng nhập lại mỗi ngày.
function vnClock(ms) {
  const shifted = new Date(ms + 7 * 3600 * 1000);
  return { day: shifted.toISOString().slice(0, 10), hour: shifted.getUTCHours(), minute: shifted.getUTCMinutes() };
}

// Đứng tin: kênh vẫn nối mà quá 90 phút của ngày làm việc (7:00–20:00 giờ VN hôm nay) không có tin nào từ `lastMs`. Cùng luật và
// ngưỡng với máy đọc Zalo (`_idle_minutes` ở web/v7_machine.py); đêm và sáng sớm vắng tin không tính.
const IDLE_MS = 90 * 60000;
const IDLE_HOURS = [7, 20];
function idleTooLong(lastMs, nowMs) {
  const midnight = Date.parse(`${vnClock(nowMs).day}T00:00:00+07:00`);
  const [opens, closes] = IDLE_HOURS.map((hour) => midnight + hour * 3600000);
  return Math.min(nowMs, closes) - Math.max(lastMs, opens) > IDLE_MS;
}

// Danh sách nhóm (hay null khi lấy lỗi) → các dòng `groups` gửi bộ não, mỗi dòng tối đa GROUP_PAGE nhóm, dòng cuối có `last`.
function groupPages(groups) {
  if (!Array.isArray(groups)) return [{ type: "groups", ok: false, groups: [], last: true }];
  const pages = [];
  for (let start = 0; start < groups.length || start === 0; start += GROUP_PAGE) {
    pages.push({ type: "groups", ok: true, groups: groups.slice(start, start + GROUP_PAGE), last: start + GROUP_PAGE >= groups.length });
  }
  return pages;
}

module.exports = {
  PROTOCOL_VERSION, MAX_LINE, MAX_TEXT_OUT, MAX_NAME, MAX_GROUPS, GROUP_PAGE, MAX_MENTIONS, MAX_IMAGE_BYTES, MAX_PICTURE_LINE, ID, CODE, THREAD_USER,
  THREAD_GROUP, kindOf, normalize, nameOf, mentionsOf, quoteOf, cdnUrl, imageUrl, isImage, download, KenhError, encode, parseCommand, groupPages,
  LineBuffer, Backoff, CloseJudge, Recent, vnClock, idleTooLong,
};
