#!/usr/bin/env node
// Tay gõ của tools/test_pg_v7_loi_gui.py: nạp đúng file sản phẩm (model, api, lõi nhập liệu, tầng gửi) vào Node, mỗi "máy" một lõi, một api,
// một bộ gửi, nói chuyện với API thật qua fetch. Không trang, không DOM, không tự biết đúng sai: số phải ra nằm hết ở bên Python.
//
// Mỗi dòng stdin một lệnh JSON, mỗi dòng stdout một kết quả ({ ok } hoặc { loi }). Chỉ nhận địa chỉ 127.0.0.1.
// Mọi lệnh ghi đứng lại chờ tới khi Python cho đi (`tha`), nên thứ tự tới máy chủ giữa nhiều máy do kịch bản quyết định, không do giờ.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { createRequire } = require('node:module');

const PREVIEW = path.join(__dirname, '..', 'cong-no-web-handoff', 'preview');
const may = new Map();
let SP = null, phien = 0;

// Nạp một file sản phẩm từ chữ của nó. `sua`: bản chép tạm đã gỡ một lớp bảo vệ, chỉ trong bộ nhớ; chỗ cần gỡ đổi đi thì ném lỗi.
function nap(file, sua) {
  const full = path.join(PREVIEW, file);
  let chu = fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n');
  for (const { tim, thay } of sua.filter(s => s.file === file)) {
    if (chu.split(tim).length !== 2) throw Error(`${file}: không còn đúng một chỗ "${tim}"`);
    chu = chu.replace(tim, () => thay);
  }
  const mod = { exports: {} };
  new Function('module', 'require', chu)(mod, createRequire(full));
  return mod.exports;
}
const napSanPham = (sua = []) => {
  SP = { model: nap('so-khach-v7-model.js', sua), api: nap('so-khach-v7-api.js', sua), loi: nap('so-khach-v7-loi-nhap.js', sua), gui: nap('so-khach-v7-loi-gui.js', sua) };
};

const layMay = ten => may.get(ten) ?? (() => { throw Error(`chưa mở máy "${ten}"`); })();
const nhip = () => new Promise(xong => { setImmediate(xong); });
// Yên: không yêu cầu nào đang đi (lệnh đang bị giữ không tính). Trả lời được đọc hết trước khi trả về nên sau đó chỉ còn microtask.
async function yen() {
  const han = Date.now() + 30_000;
  for (let lang = 0; lang < 3;) {
    await nhip();
    lang = [...may.values()].every(m => m.bay === 0) ? lang + 1 : 0;
    if (!lang) await new Promise(xong => { setTimeout(xong, 2); });
    if (Date.now() > han) throw Error('chưa yên sau 30 giây');
  }
}

function taoFetch(m) {
  const goi = async (dich, options) => {
    const response = await fetch(dich, options), chu = await response.text();
    return { ok: response.ok, status: response.status, json: async () => JSON.parse(chu), chu };
  };
  return async (url, options = {}) => {
    const dich = new URL(url, m.goc);
    if (dich.origin !== m.goc) throw Error(`ra ngoài ${m.goc}: ${dich.origin}`);
    if (options.method !== 'POST') {
      m.bay += 1;
      try {
        if (m.matDoc) throw TypeError('mất mạng khi đọc');
        return await goi(dich, options);
      } finally { m.bay -= 1; }
    }
    const ghi = { duong: dich.pathname, than: JSON.parse(options.body) };
    const hong = await new Promise(tha => { m.cho.push({ tha, ghi }); });
    m.bay += 1;
    try {
      // Mất lệnh: máy chủ chưa từng thấy. Mất trả lời: máy chủ đã trả lời (có thể đã ghi) mà máy không nhận được.
      if (hong.kieu === 'mat-lenh') { ghi.ma = 'mat-lenh'; throw TypeError('mất mạng trước khi lệnh tới'); }
      if (hong.kieu === 'cham') await new Promise(xong => { setTimeout(xong, hong.ms ?? 50); });
      // 'khac-trang': máy chủ thật tự trả 403 CROSS_SITE, thay cho mất quyền giữa chừng.
      // Trình duyệt tự gửi Origin ở mọi POST, Node thì không: thiếu là máy chủ trả INVALID_ORIGIN.
      const headers = { ...options.headers, Origin: m.goc, ...(hong.kieu === 'khac-trang' ? { 'Sec-Fetch-Site': 'cross-site' } : {}) };
      const response = await goi(dich, { ...options, headers });
      ghi.ma = response.status;
      try { ghi.traLoi = JSON.parse(response.chu); } catch { ghi.traLoi = { chu: response.chu.slice(0, 500) }; }
      if (hong.kieu === 'mat-tra-loi') throw TypeError('mất trả lời');
      return response;
    } finally {
      m.bay -= 1;
      hong.xong(ghi);
    }
  };
}

const tong = lines => {
  const theo = new Map();
  for (const line of lines ?? []) theo.set(Number(line.fee_type_id), (theo.get(Number(line.fee_type_id)) ?? 0n) + BigInt(line.amount_vnd));
  return theo;
};
const dong = data => [
  ...(data.trips ?? []).filter(x => !x.deleted).map(x => ({ key: `trip:${x.id}`, month: String(x.month).slice(0, 7), price: x.unit_price_vnd,
    date: x.event_date, noi: x.domestic_vnd, lines: x.fee_lines, tien: x.amount_vnd })),
  ...(data.legacy_rows ?? []).filter(x => x.kind === 'trip' && !x.current?.deleted).map(x => ({ key: `legacy:${x.id}`, month: String(x.current.month ?? x.month).slice(0, 7),
    price: x.current.unit_price_vnd, date: x.current.event_date, noi: x.domestic_vnd, lines: x.fee_lines,
    tien: SP.model.legacyShown(x.current.counted_vnd, x), counted: SP.model.legacyShown(x.current.counted_vnd, x) })),
];

// Phần keo trang sẽ viết (mục 9 (2) của giao thức): sau mỗi lần sổ được vẽ, api biết màn đã vẽ (shown) và lõi thấy đúng bản đó.
function bom(m, data) {
  if (!m.ve || data?.status !== 'active') return;
  m.api.shown();
  const cells = new Map(), thang = new Map(), order = [];
  const dat = (row, col, v) => { if (v !== null && v !== undefined) cells.set(`${row}|${col}`, String(v)); };
  for (const row of dong(data)) {
    thang.set(row.key, row.month);
    if (row.month === m.thang) order.push(row.key);
    dat(row.key, 'price', row.price); dat(row.key, 'date', row.date); dat(row.key, 'fee:domestic', row.noi); dat(row.key, 'counted', row.counted);
    for (const [type, v] of tong(row.lines)) dat(row.key, `fee:${type}`, v);
    for (const line of row.lines ?? []) if (line.id !== null) dat(row.key, `line:${line.id}`, line.amount_vnd);
  }
  m.core.on.snapshot(data.version, cells, order, { thang });
}

const banSo = m => {
  const data = m.api.snapshot();
  return { version: data.version, dong: Object.fromEntries(dong(data).map(row => [row.key.replace(':', '-'), {
    thang: row.month, ngay: row.date ?? null, gia: row.price ?? null, noi: row.noi ?? null, tien: row.tien ?? null,
    dong: (row.lines ?? []).map(line => [Number(line.fee_type_id), String(line.amount_vnd), line.note ?? null]),
  }])) };
};
const chay = (m, viec) => { Promise.resolve().then(viec).catch(error => { m.loiJs.push(String(error?.stack ?? error).slice(0, 600)); }); };
const gui = m => chay(m, () => m.gui.day());
const o = x => ({ row: `${x.row.split('-')[0]}:${x.row.split('-')[1]}`, col: x.col });
// Đưa sự kiện vào lõi rồi báo lệnh mới (nếu có) và số người dùng đang thấy ở ô đó ngay trước khi gõ.
function goLoi(m, addr, lam) {
  const thay = m.core.shown(addr), truoc = new Set(m.core.s.outbox.map(c => c.id));
  lam();
  const moi = m.core.s.outbox.filter(c => !truoc.has(c.id));
  return { id: moi[0]?.id ?? null, thay };
}

const LENH = {
  async nap({ sua }) { napSanPham(sua); return {}; },
  /** Mở (hay mở lại) một máy: lõi, api, bộ gửi mới, rồi đọc sổ. */
  async mo({ may: ten, goc, so, thang }) {
    if (!SP) napSanPham();
    if (new URL(goc).hostname !== '127.0.0.1') throw Error('chỉ nhận địa chỉ 127.0.0.1');
    const m = { goc: new URL(goc).origin, thang, cho: [], bay: 0, noi: [], loiJs: [], ve: true };
    may.set(ten, m);
    phien += 1;
    m.core = SP.loi.tao({ order: [], cells: [], version: 0, thang: new Map(), session: `${ten}-${phien}-${so}`, policy: { arrows: 'ignore', secondMove: 'hold' }, hoi: () => null });
    const ve = data => bom(m, data);
    m.api = SP.api.create({ customerId: so, fetcher: taoFetch(m), onSnapshot: ve, onPatched: ve, onNotice: chu => { m.noi.push(chu); } });
    m.gui = SP.gui.tao({ core: m.core, api: m.api });
    await m.api.read();
    await yen();
    return {};
  },
  /** Gõ một số vào một ô rồi Enter. `khoan`: [loại, số] chỉ khoản phụ phí đang hiện trong ô Khác (col: 'line'). */
  async go({ may: ten, row, col, chu, khoan }) {
    const m = layMay(ten), addr = o({ row, col });
    if (col === 'line') {
      const line = dong(m.api.snapshot()).find(x => x.key === addr.row)?.lines?.find(x => Number(x.fee_type_id) === khoan[0] && String(x.amount_vnd) === khoan[1]);
      if (!line) throw Error(`không thấy khoản ${khoan} ở ${addr.row}`);
      addr.col = `line:${line.id}`;
    }
    const ket = goLoi(m, addr, () => { m.core.on.click(addr); m.core.on.input(chu); m.core.on.enter(); });
    gui(m);
    await yen();
    return ket;
  },
  /** Cộng một khoản ở ô Khác. */
  async them({ may: ten, row, loai, chu }) {
    const m = layMay(ten), addr = o({ row, col: `fee:${loai}` });
    const ket = goLoi(m, addr, () => m.core.on.add(addr.row, loai, chu));
    gui(m);
    await yen();
    return ket;
  },
  /** Lệnh đang bị giữ (chưa tới máy chủ). */
  async nhin({ may: ten }) { const m = layMay(ten); return { so: m.cho.length, ghi: m.cho[0]?.ghi ?? null }; },
  /** Cho lệnh bị giữ đầu tiên đi theo một kiểu mạng, đợi máy yên, trả lệnh kèm mã trả lời của máy chủ. */
  async tha({ may: ten, kieu = 'thuong', ms }) {
    const m = layMay(ten), held = m.cho.shift();
    if (!held) throw Error(`máy ${ten} không có lệnh nào đang chờ`);
    const ghi = await new Promise(xong => { held.tha({ kieu, ms, xong }); });
    await yen();
    return ghi;
  },
  async thu({ may: ten }) { const m = layMay(ten); chay(m, () => m.gui.thuLai()); await yen(); return {}; },
  /** Đọc lại sổ như nhịp 60 giây của trang. */
  async tai({ may: ten }) { const m = layMay(ten); await m.api.read(); gui(m); await yen(); return {}; },
  /** "Ghi số của tôi" ở câu báo `id`: trả lệnh mới và số của người kia đang hiện. */
  async mine({ may: ten, id }) {
    const m = layMay(ten), cau = m.core.s.notices.find(x => x.id === id);
    if (!cau) throw Error(`không có câu báo ${id}`);
    const ket = goLoi(m, cau.addr, () => m.core.on.mine(id));
    gui(m);
    await yen();
    return ket;
  },
  async bo({ may: ten, id }) { const m = layMay(ten); m.core.on.dismiss(id); gui(m); await yen(); return {}; },
  async tiep({ may: ten }) { const m = layMay(ten); m.core.on.resume(); gui(m); await yen(); return {}; },
  /** Trang cũ: gửi thẳng qua api.submit, không có số đã thấy. */
  async cu({ may: ten, viec, than }) { const m = layMay(ten); chay(m, () => m.api.submit(viec, than)); await yen(); return {}; },
  /** Ô chữ hãng tàu: lệnh xếp hàng ghi nền, không có số đã thấy. */
  async chu({ may: ten, chuyen, value }) {
    const m = layMay(ten);
    chay(m, () => m.api.quick('tripInfo', { trip_id: chuyen, field: 'carrier', value }, { label: 'ô hãng tàu' }));
    await yen();
    return {};
  },
  /** Một cửa của tầng gửi (chu, doiLoai, xoaNhieu, themNhieu), rồi lệnh đi đúng đường trang đang dùng: `nen` là hàng đợi ghi nền. */
  async cua({ may: ten, cua, doi, nen }) {
    const m = layMay(ten), [action, fields] = SP.gui[cua](...doi);
    chay(m, () => (nen ? m.api.quick(action, fields, { label: cua }) : m.api.submit(action, fields)));
    await yen();
    return {};
  },
  /** "Thử lại" ở đầu sổ, cho lệnh của đường thường. */
  async lai({ may: ten }) { const m = layMay(ten); chay(m, () => m.api.retry()); await yen(); return {}; },
  /** Mọi lượt đọc sổ của máy này hỏng (bat: true) cho tới khi bật lại. */
  async matDoc({ may: ten, bat }) { layMay(ten).matDoc = bat; return {}; },
  /** Đang gõ dở ô khác thì trang hoãn vẽ (bat: false); vẽ lại thì api và lõi thấy bản đang giữ. */
  async ve({ may: ten, bat }) { const m = layMay(ten); m.ve = bat; if (bat) bom(m, m.api.snapshot()); gui(m); await yen(); return {}; },
  async xem({ may: ten }) {
    const m = layMay(ten), hang = addr => (addr ? { row: addr.row.replace(':', '-'), col: addr.col } : null);
    return {
      cho: m.cho.length, noi: m.noi.splice(0), loiJs: m.loiJs.splice(0), chuaGui: m.gui.chuaGui, dangGui: m.gui.dangGui, pending: m.api.hasPending(),
      doi: m.core.s.outbox.map(c => ({ id: c.id, ...hang(c.addr), op: c.op, value: c.value, state: c.state })),
      cau: m.core.s.notices.map(c => ({ id: c.id, kind: c.kind, ...hang(c.addr ?? c.tu), value: c.value, code: c.code ?? null, doc: !!c.doc })),
      chan: [...m.core.s.chan], ban: banSo(m),
    };
  },
};

async function main() {
  const tra = ket => process.stdout.write(`${JSON.stringify(ket)}\n`);
  for await (const line of readline.createInterface({ input: process.stdin })) {
    if (!line.trim()) continue;
    try {
      const { lenh, ...thamSo } = JSON.parse(line);
      if (!Object.hasOwn(LENH, lenh)) throw Error(`lệnh lạ: ${lenh}`);
      tra({ ok: await LENH[lenh](thamSo) });
    } catch (error) { tra({ loi: String(error?.stack ?? error).slice(0, 1500) }); }
  }
  process.exit(0);   // lệnh còn bị giữ không bao giờ đi
}

main();
