"use strict";
// Giấy bảo hiểm và booking từ Zalo (BAO-HIEM-ZALO-01 F4, specs/v7-bao-hiem-zalo.md): kênh bot giữ phiên duy nhất của nick, nên
// chính nó lấy hai thứ job bảo hiểm cần, chỉ ở hai nhóm khai trong `<ZALO_KENH_STATE>/nhom-giay.json`
// (`{"bao_hiem": "<mã nhóm>", "booking": "<mã nhóm>"}`):
// - nhóm bảo hiểm: tải tệp PDF vào `<ZALO_KENH_GIAY>/<24 ký tự băm>-<tên>.pdf`;
// - nhóm booking: tách cặp container–booking, gộp vào `<ZALO_KENH_GIAY>/bookings.json`. Chữ tin không ghi đĩa, không vào nhật ký.
// Tin mới xử lý ngay; 15 phút một lần khi đang nối thì đọc lại từ tin mới nhất tới tin đã đọc ở lần trước (`getCloudMessage`), để
// không sót tin lúc kênh ngắt và tin do chính nick gửi (kênh không nghe tin đó). `status.json` cho máy canh, chỉ giờ và số đếm.

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const core = require("./core");

const VISIT_MS = 15 * 60000;
const FIRST_MS = 10 * 86400000; // lần đầu đọc lại 10 ngày; link tệp Zalo hết hạn sau khoảng hai tuần (đo 16/12/2026)
const MAX_PAGES = 40; // 50 tin mỗi trang; nhóm booking khoảng 95 tin/ngày
const PAGE_PAUSE_MS = 1000;
const MAX_PDF_BYTES = 25 * 1024 * 1024; // = trần của bước nhập
const PDF_TIMEOUT_MS = 60000;
const MAX_TRIES = 700; // thử lại mỗi lần đọc, khoảng một tuần rồi thôi
const DONE_KEPT = 1000;
const FILE_HOST = /(^|\.)(dlfl\.vn|dlfl\.me|flchat\.vn|zdn\.vn|zadn\.vn)$/;
const NO_MORE = -69; // mã lỗi getCloudMessage: máy chủ hết tin cũ

// (container, booking) của tin có đúng một container và một dòng booking, khác thì null: luật của insurance_native.booking_pair.
function bookingPair(text) {
  const tokens = new Set(text.match(/(?<![A-Z0-9])[A-Z]{4}[0-9]{7}(?![A-Z0-9])/g));
  if (tokens.size !== 1) return null;
  const lines = text.replace(/\r\n?/g, "\n");
  const field = /^[^\p{L}\p{N}_]*Booking[ \t]*:[ \t]*(.+)$/imu.exec(lines) ?? /^[^\p{L}\p{N}_]*Book[ \t]*:[ \t]*(.+)$/imu.exec(lines);
  const booking = field && /[A-Z0-9]{6,}/.exec(field[1].toUpperCase());
  return booking ? [[...tokens][0], booking[0]] : null;
}

function parsed(value) {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

// Tệp PDF trong một tin → `{url, name, size, md5}`; tin khác loại thì null. Tên dùng làm tên file: bỏ ký tự điều khiển và dấu
// gạch chéo. `size`, `md5` là số Zalo ghi trong tin, không có thì null.
function pdfOf(data) {
  const content = data.msgType === "share.file" ? parsed(data.content) : null;
  if (!content || typeof content.title !== "string") return null;
  const name = content.title.normalize("NFKC").replace(/[\p{C}/\\]/gu, "").trim().toLowerCase();
  if (!name.endsWith(".pdf")) return null;
  const params = parsed(content.params) ?? {};
  return {
    url: String(content.href ?? ""), name: `${[...name.slice(0, -4)].slice(0, 60).join("")}.pdf`,
    size: /^[0-9]{1,12}$/.test(String(params.fileSize ?? "")) ? Number(params.fileSize) : null,
    md5: /^[0-9a-f]{32}$/.test(params.checksum) ? params.checksum : null,
  };
}

function readJson(file, empty) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return empty;
    throw error;
  }
}

// Ghi qua file tạm cùng thư mục rồi đổi tên, để bước nhập không đọc phải file đang ghi dở. 0640: nhóm của thư mục đọc được.
function write(file, body, mode) {
  const tmp = path.join(path.dirname(file), `.giay-${process.pid}.tmp`);
  fs.writeFileSync(tmp, body, { mode });
  fs.chmodSync(tmp, mode);
  fs.renameSync(tmp, file);
}

class GiayNhom {
  constructor({ outDir, stateDir, groups, note = () => {}, now = Date.now, fetchImpl = globalThis.fetch,
    sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }) }) {
    Object.assign(this, { outDir, groups, note, now, fetchImpl, sleep });
    this.stateFile = path.join(stateDir, "giay-state.json");
    // seen: giờ tin mới nhất đã đọc của từng nhóm; done: tin PDF đã tải; waiting: tin PDF chưa tải được.
    this.state = { seen: {}, done: [], waiting: {}, ...readJson(this.stateFile, {}) };
    this.lastVisit = 0;
    this.visiting = false;
    this.fetching = null;
    this.statusFile = path.join(outDir, "status.json");
    this.status = { visit: null, waiting: 0, ...readJson(this.statusFile, {}) };
  }

  // Thiếu thư mục hay file khai nhóm, hoặc file hỏng: không bật, kênh bot vẫn chạy như thường.
  static open({ outDir, stateDir, note, ...rest }) {
    if (!outDir) return null;
    try {
      const { bao_hiem: baoHiem, booking } = JSON.parse(fs.readFileSync(path.join(stateDir, "nhom-giay.json"), "utf8"));
      if (![baoHiem, booking].every((id) => typeof id === "string" && core.ID.test(id)) || baoHiem === booking) throw new Error("ids");
      return new GiayNhom({ outDir, stateDir, note, groups: { baoHiem, booking }, ...rest });
    } catch {
      note("giay_off");
      return null;
    }
  }

  // Một tin vừa tới từ zca-js (mọi nhóm, mọi người): chỉ giữ tin của hai nhóm.
  live(message) {
    const group = message?.type === core.THREAD_GROUP && Object.keys(this.groups).find((key) => this.groups[key] === String(message.threadId));
    if (!group) return Promise.resolve();
    try {
      this.take(group, [message]);
    } catch {
      this.note("giay_not_saved"); // lần đọc lại sau lấy bù
    }
    return this.fetchWaiting();
  }

  take(group, messages) {
    const rows = messages.map((message) => message?.data).filter((data) => data && typeof data === "object");
    if (group === "booking") {
      this.addPairs(rows.map((data) => typeof data.content === "string" && bookingPair(data.content)).filter(Boolean));
      return;
    }
    for (const data of rows) {
      const id = String(data.msgId ?? "");
      const pdf = core.ID.test(id) && !this.state.done.includes(id) && !this.state.waiting[id] && pdfOf(data);
      if (pdf) this.state.waiting[id] = { ...pdf, tries: 0 };
    }
    this.save();
  }

  addPairs(found) {
    const file = path.join(this.outDir, "bookings.json");
    const { pairs } = readJson(file, { pairs: {} });
    const fresh = found.filter(([container, booking]) => !pairs[container]?.includes(booking));
    if (!fresh.length) return;
    for (const [container, booking] of fresh) pairs[container] = [...new Set([...(pairs[container] ?? []), booking])].sort();
    write(file, JSON.stringify({ pairs, updated: new Date(this.now()).toISOString() }), 0o640);
  }

  save() {
    write(this.stateFile, JSON.stringify(this.state), 0o600);
  }

  // Mỗi lúc một lượt tải: tin tới trong lúc đang tải thì vòng lặp của lượt đó lấy luôn.
  fetchWaiting() {
    this.fetching ??= this.fetchAll().catch(() => this.note("giay_not_saved")).finally(() => { this.fetching = null; });
    return this.fetching;
  }

  async fetchAll() {
    const tried = new Set();
    for (let id; (id = Object.keys(this.state.waiting).find((key) => !tried.has(key)));) {
      tried.add(id);
      const item = this.state.waiting[id];
      try {
        const body = await this.pdf(item);
        write(path.join(this.outDir, `${crypto.createHash("sha256").update(body).digest("hex").slice(0, 24)}-${item.name}`), body, 0o640);
        delete this.state.waiting[id];
        this.state.done = [...this.state.done, id].slice(-DONE_KEPT);
      } catch (error) {
        this.note(`giay_${error instanceof core.KenhError ? error.code : "not_saved"}`);
        item.tries += 1;
        if (item.tries >= MAX_TRIES) delete this.state.waiting[id];
      }
      this.save();
    }
    this.report();
  }

  async pdf({ url, size, md5 }) {
    const start = core.cdnUrl(url, FILE_HOST);
    if (!start) throw new core.KenhError("bad_url");
    const body = await core.download(start, { fetchImpl: this.fetchImpl, limit: MAX_PDF_BYTES, timeoutMs: PDF_TIMEOUT_MS, hosts: FILE_HOST });
    if (body.subarray(0, 5).toString("latin1") !== "%PDF-") throw new core.KenhError("not_pdf");
    if ((size !== null && body.length !== size) || (md5 && crypto.createHash("md5").update(body).digest("hex") !== md5)) {
      throw new core.KenhError("wrong_bytes");
    }
    return body;
  }

  due() {
    return !this.visiting && this.now() - this.lastVisit >= VISIT_MS;
  }

  async visit(api) {
    this.visiting = true;
    this.lastVisit = this.now();
    const visit = { at: new Date(this.now()).toISOString(), messages: 0, gap: false, error: "" };
    try {
      for (const group of Object.keys(this.groups)) {
        const { messages, gap } = await this.readBack(api, group);
        visit.messages += messages;
        visit.gap ||= gap;
      }
    } catch (error) {
      visit.error = error instanceof core.KenhError ? error.code : "not_saved";
      this.note(`giay_visit_${visit.error}`);
    } finally {
      this.visiting = false;
    }
    this.status.visit = visit;
    await this.fetchWaiting();
  }

  // Đọc từ tin mới nhất lùi về tin đã đọc lần trước. `gap`: hết trang hay máy chủ hết tin mà chưa tới tin đó, có thể sót.
  async readBack(api, group) {
    const before = this.state.seen[group];
    const since = before ?? this.now() - FIRST_MS;
    let newest = since;
    let messages = 0;
    let page = { hasMore: 1 };
    let reached = false;
    for (let count = 0; count < MAX_PAGES && page.hasMore && !reached; count += 1) {
      if (count) await this.sleep(PAGE_PAUSE_MS);
      const next = await this.page(api, group, page);
      const times = next.groupMsgs.map((message) => Number(message?.data?.ts)).filter((ts) => Number.isSafeInteger(ts) && ts > 0);
      this.take(group, next.groupMsgs);
      messages += times.filter((ts) => ts > since).length;
      newest = Math.max(newest, ...times);
      reached = times.some((ts) => ts <= since);
      const stuck = !next.groupMsgs.length && (next.isFiltered || next.lastMsgId === page.lastMsgId); // zca-js: thôi lật trang
      page = stuck ? { hasMore: 0 } : next;
    }
    if (newest > since) {
      this.state.seen[group] = newest;
      this.save();
    }
    return { messages, gap: !reached && (before !== undefined || Boolean(page.hasMore)) };
  }

  async page(api, group, last) {
    try {
      const next = await api.getCloudMessage(this.groups[group], last.lastMsgId, { isOld: last.isOld });
      if (Array.isArray(next?.groupMsgs)) return next;
    } catch (error) {
      if (last.lastMsgId && error?.code === NO_MORE) return { groupMsgs: [], hasMore: 0, isFiltered: 1 };
    }
    throw new core.KenhError("zalo_error");
  }

  report() {
    this.status.waiting = Object.values(this.state.waiting).filter((item) => item.tries).length;
    write(this.statusFile, JSON.stringify(this.status), 0o640);
  }
}

module.exports = { GiayNhom, bookingPair, pdfOf, VISIT_MS, FIRST_MS, MAX_PAGES, MAX_TRIES };
