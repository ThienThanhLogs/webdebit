#!/usr/bin/env node
// Tay gõ của tools/test_pg_v7_nhap_lieu.py: mở trang Sổ khách thật bằng Chromium ẩn, gõ, đọc lại màn. Không tự biết đúng sai.
//
// Nhận mỗi dòng một lệnh JSON ở stdin, trả mỗi dòng một kết quả JSON ở stdout ({ ok: … } hoặc { loi: "…" }). Kịch bản, số phải ra và
// phép so với PostgreSQL nằm hết ở bên Python, để trang không tự chấm điểm cho mình.
// Chỉ nhận địa chỉ 127.0.0.1 và chặn mọi yêu cầu ra chỗ khác: không có đường nào tới web thật hay bản thử.
'use strict';
const readline = require('node:readline');
const { chromium } = require('playwright');

const TRANG = 'so-khach-v7-live.html', HAN = 20_000;
const NHIP = ['/api/v7/presence', '/api/v7/client-log'];   // nhịp của trang, không phải lệnh sổ
const may = new Map();   // tên máy → { context, page, lenh: [], mang: [], loiJs: [] }
let browser = null;

const layMay = ten => may.get(ten) ?? (() => { throw Error(`chưa mở máy "${ten}"`); })();

async function moMay(ten, goc) {
  if (new URL(goc).hostname !== '127.0.0.1') throw Error('chỉ nhận địa chỉ 127.0.0.1');
  browser ??= await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', reducedMotion: 'reduce', serviceWorkers: 'block' });
  const m = { ten, goc, context, page: null, lenh: [], mang: [], loiJs: [], docMs: 0 };
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== new URL(m.goc).origin) return route.abort();
    if (m.docMs && request.method() === 'GET' && url.pathname.endsWith('/api/v7/ledger')) await new Promise(xong => { setTimeout(xong, m.docMs); });
    if (request.method() !== 'POST' || NHIP.some(duong => url.pathname.startsWith(duong))) return route.continue();
    const so = m.lenh.push({ duong: url.pathname, than: request.postDataJSON(), ma: null }) - 1;
    const hong = m.mang.shift() ?? { kieu: 'thuong' };
    // Mất trả lời: máy chủ đã nhận (và có thể đã ghi) nhưng trang không bao giờ biết. Mất lệnh: máy chủ chưa từng thấy.
    if (hong.kieu === 'mat-lenh') { m.lenh[so].ma = 'mat-lenh'; return route.abort('connectionfailed'); }
    if (hong.kieu === 'tu-choi') {
      m.lenh[so].ma = hong.ma;
      return route.fulfill({ status: hong.ma, contentType: 'application/json', body: JSON.stringify({ error: hong.loi, message: 'Từ chối giả của bài thử.' }) });
    }
    try {
      const response = await route.fetch();
      m.lenh[so].ma = response.status();
      if (hong.kieu === 'mat-tra-loi') return await route.abort('connectionfailed');
      if (hong.kieu === 'cham') await new Promise(xong => { setTimeout(xong, hong.ms); });
      return await route.fulfill({ response });
    } catch (error) { m.lenh[so].ma ??= `lỗi: ${String(error.message).split('\n')[0]}`; return undefined; }
  });
  m.page = await context.newPage();
  m.page.setDefaultTimeout(HAN);
  m.page.on('pageerror', error => m.loiJs.push(String(error.message).split('\n')[0]));
  may.set(ten, m);
  return m;
}

/** Trang đã nhận trả lời cho mọi lệnh và vẽ lại sổ (CHO-GHI-01). */
async function yen(page, han = HAN) {
  let hen;
  const muon = new Promise((_, hong) => { hen = setTimeout(() => hong(Error(`trang chưa yên sau ${han / 1000} giây`)), han); });
  const xong = page.evaluate(() => window.SoKhachV7Api.idle());
  xong.catch(() => {});
  try { await Promise.race([xong, muon]); } finally { clearTimeout(hen); }
}

// Chạy trong trang: số đang hiện ở từng hàng và ở dòng tổng của tháng. Chữ số và dấu trừ thôi; ô trống là ''.
function docMan() {
  const so = td => (td?.querySelector('input') ? `dang-go:${td.querySelector('input').value}` : (td?.textContent ?? '').replace(/−/g, '-').replace(/[^\d-]/g, ''));
  const hang = {};
  for (const tr of document.querySelectorAll('tr[data-row]')) {
    const phi = {};
    for (const td of tr.querySelectorAll('td.fee.own[data-fee-type]')) phi[td.dataset.feeType] = so(td);
    hang[tr.dataset.row] = { gia: so(tr.querySelector('[data-field="unit_price_vnd"]')), phi, khac: so(tr.querySelector('td.fee-other')), vat: so(tr.querySelector('td.vat')), thanhTien: so(tr.lastElementChild) };
  }
  // Khách trả dư thì đầu trang đổi nhãn, số không mang dấu trừ.
  const du = /dư/i.test(document.querySelector('.head-item.total span')?.textContent ?? '') ? '-' : '';
  return { hang, xem: document.querySelector('.month-chip[aria-current]')?.dataset.month, thang: so(document.querySelector('tr.subtotal .amount-total')), tongNo: du + so(document.querySelector('.head-item.total strong')),
    chu: document.body.innerText.slice(0, 60_000) };
}

// Chạy trong trang: Ctrl+V ở chỗ đang đứng. Khay nhớ tạm thật là của máy người chạy thử nên không đụng tới.
function dan(chu) {
  const clipboardData = new DataTransfer();
  clipboardData.setData('text/plain', chu);
  document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
}

const LENH = {
  /** Mở sổ ở một tháng; `loi` bật đường nhập liệu mới. */
  async mo({ may: ten, goc, so, thang, loi = false }) {
    const m = may.get(ten) ?? await moMay(ten, goc);
    m.goc = goc;
    await m.page.goto(`${goc}/${TRANG}?customer=${so}&month=${thang}${loi ? '&nhap-loi=1' : ''}`, { waitUntil: 'load', timeout: 60_000 });
    await m.page.waitForFunction(() => document.querySelector('.book-head') && document.querySelector('tr[data-row]'), null, { timeout: 60_000 });
    await yen(m.page);
    return {};
  },
  /** Các động tác liền nhau: { bam: bộ chọn }, { ctrl: bộ chọn } (Ctrl + bấm), { phim: 'Enter' }, { chu: '123' }, { dan: 'chữ dán vào chỗ đang đứng' }, { chon: danh sách, gia }, { cho: ms },
   *  { doi: bộ chọn }, { lien: ['Enter', '7'] } là các phím tới trong cùng một nhịp, trước khi trang kịp vẽ lại. `nhip` là ms giữa hai phím. */
  async go({ may: ten, chuoi, nhip = 0 }) {
    const { page } = layMay(ten);
    for (const buoc of chuoi) {
      if (buoc.bam) await page.locator(buoc.bam).first().click();
      else if (buoc.ctrl) await page.locator(buoc.ctrl).first().click({ modifiers: ['Control'] });
      else if (buoc.phim) await page.keyboard.press(buoc.phim);
      else if (buoc.chu) await page.keyboard.type(buoc.chu, { delay: nhip });
      else if (buoc.dan) await page.evaluate(dan, buoc.dan);
      else if (buoc.lien) await page.evaluate(phim => { for (const key of phim) document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); }, buoc.lien);
      else if (buoc.chon) await page.locator(buoc.chon).first().selectOption(buoc.gia);
      else if (buoc.cho) await page.waitForTimeout(buoc.cho);
      else if (buoc.doi) await page.locator(buoc.doi).first().waitFor();
      else throw Error(`động tác lạ: ${JSON.stringify(buoc)}`);
    }
    return {};
  },
  async yen({ may: ten, han }) { await yen(layMay(ten).page, han); return {}; },
  /** Chờ tới khi chữ trên màn có (hay hết) một câu. */
  async cho({ may: ten, chu, het = false }) {
    await layMay(ten).page.waitForFunction(([cau, mat]) => document.body.innerText.includes(cau) !== mat, [chu, het]);
    return {};
  },
  async dem({ may: ten, chon }) { return layMay(ten).page.locator(chon).count(); },
  /** Chữ đang nằm trong các ô nhập (innerText không thấy). */
  async chu({ may: ten, chon }) { return layMay(ten).page.locator(chon).evaluateAll(ds => ds.map(o => o.value)); },
  async man({ may: ten }) { return layMay(ten).page.evaluate(docMan); },
  /** Đóng tab hay tải lại lúc này thì trang có hỏi trước không. */
  async roiTrang({ may: ten }) {
    return layMay(ten).page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
  },
  /** Mỗi lệnh ghi kế tiếp lấy một kiểu mạng từ danh sách; hết danh sách là mạng thường. */
  async mang({ may: ten, kieu }) { layMay(ten).mang = [...kieu]; return {}; },
  /** Từ giờ mỗi lượt đọc sổ về chậm ngần này; 0 là như thường. */
  async docCham({ may: ten, ms }) { layMay(ten).docMs = ms; return {}; },
  /** Các lệnh ghi trang đã gửi từ lần hỏi trước, kèm mã trả lời, và lỗi JS. */
  async lenh({ may: ten }) { const m = layMay(ten); return { lenh: m.lenh.splice(0), loiJs: m.loiJs.splice(0) }; },
  /** Ảnh của ca đỏ: máy chưa mở hay trang đã hỏng thì thôi, không che mất lỗi thật. */
  async anh({ may: ten, file }) { await may.get(ten)?.page.screenshot({ path: file }).catch(() => {}); return {}; },
  async dong({ may: ten }) { await layMay(ten).context.close(); may.delete(ten); return {}; },
};

async function main() {
  const tra = ket => process.stdout.write(`${JSON.stringify(ket)}\n`);
  for await (const dong of readline.createInterface({ input: process.stdin })) {
    if (!dong.trim()) continue;
    try {
      const { lenh, ...thamSo } = JSON.parse(dong);
      if (!Object.hasOwn(LENH, lenh)) throw Error(`lệnh lạ: ${lenh}`);
      tra({ ok: await LENH[lenh](thamSo) });
    } catch (error) { tra({ loi: String(error?.message ?? error).slice(0, 1500) }); }
  }
  await browser?.close();
}

main();
