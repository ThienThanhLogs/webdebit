#!/usr/bin/env node
// Gõ thử như người dùng trên bản thử (staging) của hao: ghi thật qua API thật vào DB bản sao, tải lại trang xem số còn không, rồi gỡ ra.
//
//   node scripts/thu-ghi-staging.js                      ba việc: phụ phí, đơn giá, phiếu thu; tự chọn một sổ có chuyến gõ được
//   node scripts/thu-ghi-staging.js --viec phi,gia       chỉ các việc này (phi, gia, thu)
//   node scripts/thu-ghi-staging.js --so 149             đúng sổ này
//   … --ban-sua                                          CSS, JS, HTML lấy từ worktree: thử bản sửa giao diện trước khi merge
//
// Lý do tồn tại: test trình duyệt trong repo chạy với máy chủ giả, nên không chứng minh được số vừa gõ nằm trong PostgreSQL. Trước lệnh
// này, chỗ đó phải nhờ người dùng gõ một số thật trên web thật. Cách dùng: docs/development.md, mục "Gõ thử trên bản thử (staging)".
//
// Ba khóa để không bao giờ ghi vào máy thật (test: scripts/test-thu-ghi-staging.js, preview/test-thu-ghi-staging-browser.js):
//   1. Địa chỉ luôn là cổng bản thử, tự suy từ WEBDEBIT_WEB_URL; lệnh không nhận địa chỉ nào khác.
//   2. Máy chủ phải tự nhận là bản sao (`real_copy: true` trong sổ, máy thật không gửi cờ này). Hỏi lại trước mỗi việc.
//   3. Trong trình duyệt của lệnh, chỉ các lệnh ghi ở DUONG_GHI và đúng mã sổ đang thử được đi; lệnh ghi khác bị chặn và tính là hỏng.
// Lệnh cũng chờ khi bản thử đang bận: có lượt Deploy hao (khởi động lại bản thử, so số sổ trước và sau) hoặc quanh giờ làm mới DB 04:30.
// Chỉ in tên việc, mã sổ và số bịa do lệnh gõ; không in tên khách, số container hay số tiền của sổ.
'use strict';
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const PREVIEW = path.resolve(__dirname, '..', 'cong-no-web-handoff', 'preview');
const CONG_BAN_THU = '8446';   // docs/hao-auto-deploy.md, mục Bản thử (staging)
const TRANG = 'so-khach-v7-live.html', GOI = 'so-khach-v7-pack.js';
const PHI = 345_000n, THEM_GIA = 1_100_000n, THU = 1_234_000n, GHI_CHU = 'Lệnh gõ thử trên bản thử';
const TOI_DA_SO = 12;   // tự chọn sổ thì đọc tối đa chừng này sổ: bản thử chỉ có một kết nối DB
const DUONG_GHI = new Set(['/api/v7/trips/fees/set', '/api/v7/trips/price', '/api/v7/receipts', '/api/v7/receipts/void', '/api/v7/rows/delete/preview']);
// Trang tự gửi các nhịp này lúc mở hay lúc báo lỗi, không phải lệnh sổ: chặn im lặng.
const NHIP = ['/api/v7/presence', '/api/v7/client-log'];
const LAM_MOI = ['04:25', '04:45'];   // giờ VN, quanh lượt làm mới DB bản thử lúc 04:30

// ---- Khóa ----
/** Địa chỉ bản thử, cùng máy với web thật nhưng luôn ở cổng riêng của bản thử. */
function diaChiBanThu(webUrl) {
  const url = new URL(webUrl);
  return `https://${url.hostname}:${CONG_BAN_THU}`;
}

/** 'di' | 'chan' (nhịp của trang, bỏ im lặng) | 'la' (lệnh ghi không được phép: chặn và tính là hỏng). */
function xetLuot({ method, url, body }, { goc, so, banSao }) {
  const to = new URL(url), cungMay = to.origin === new URL(goc).origin;
  if (NHIP.some(duong => to.pathname.startsWith(duong))) return 'chan';
  if (method === 'GET') return cungMay ? 'di' : 'chan';
  return cungMay && banSao && method === 'POST' && DUONG_GHI.has(to.pathname) && body?.customer_id === so ? 'di' : 'la';
}

/** Lý do phải chờ, hoặc null khi bản thử rảnh. `luotDeploy`: trạng thái các lượt Deploy hao gần đây, null khi không hỏi được GitHub. */
function lyDoCho(luc, luotDeploy) {
  const gio = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' }).format(luc);
  if (gio >= LAM_MOI[0] && gio <= LAM_MOI[1]) return `đang trong giờ làm mới DB bản thử (${LAM_MOI.join(' tới ')} giờ VN)`;
  if (!luotDeploy) return 'không hỏi được GitHub có lượt Deploy hao nào đang chạy không (cần gh đã đăng nhập)';
  return luotDeploy.some(status => status !== 'completed') ? 'đang có lượt Deploy hao chạy hoặc xếp hàng' : null;
}
function cacLuotDeploy() {
  const run = spawnSync('gh', ['run', 'list', '--workflow', 'deploy-hao.yml', '--limit', '10', '--json', 'status'], { cwd: __dirname, encoding: 'utf-8', timeout: 30_000, windowsHide: true });
  try { return run.status === 0 ? JSON.parse(run.stdout).map(item => item.status) : null; } catch { return null; }
}

// ---- Sổ ----
/** Mọi con số tiền của sổ, để so trước và sau khi gỡ. Phân bổ của phiếu cũ không nằm ở đây: ghi phiếu mới là phân bổ lại, hủy thì không. */
function dauTien(ledger) {
  const khoan = lines => (lines ?? []).map(line => [line.fee_type_id, line.amount_vnd, line.note ?? null]).sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
  return JSON.stringify({
    tong: ledger.total_outstanding_vnd,
    thang: ledger.months.map(row => [row.month, row.charges_vnd, row.end_of_month_vnd]),
    chuyen: ledger.trips.map(trip => [trip.id, trip.unit_price_vnd, trip.other_fee_vnd, trip.vat_vnd ?? null, trip.amount_vnd, khoan(trip.fee_lines)]),
    phieu: ledger.receipts.filter(row => row.voided_by_event == null).map(row => [row.pid, row.date, row.method, row.amount_vnd, row.reference]),
  });
}
const cuoiThang = (ledger, month) => BigInt(ledger.months.find(row => row.month === month)?.end_of_month_vnd ?? 0);
const timChuyen = (ledger, id) => ledger.trips.find(trip => trip.id === id);

/** Chuyến gõ thử được: chuyến web đã có đơn giá, không chờ ai xem, và một loại phí có cột mà chuyến chưa có. Mới nhất trước. */
function chonO(ledger) {
  const loai = (ledger.fee_columns ?? []).filter(column => !column.ocean).map(column => Number(column.fee_type_id));
  return ledger.trips.filter(trip => trip.editable !== false && !trip.is_fee_only && !trip.is_missing_price && trip.review_reason == null
    && trip.unit_price_vnd !== null && BigInt(trip.unit_price_vnd) >= 1_000_000n)
    .sort((a, b) => b.month.localeCompare(a.month) || b.id - a.id)
    .flatMap(trip => loai.filter(id => !(trip.fee_lines ?? []).some(line => Number(line.fee_type_id) === id)).map(id => ({ trip: trip.id, month: trip.month, loai: id })));
}

// ---- Trang ----
const oPhi = (page, o) => page.locator(`td.fee.own[data-fee-target="trip:${o.trip}"][data-fee-type="${o.loai}"]`);
const oGia = (page, o) => page.locator(`td.editable[data-trip="${o.trip}"][data-field="unit_price_vnd"]`);
const dongPhieu = (page, pid) => page.locator(`.row-more[data-more="receipt:${pid}"]`);
const chuSo = text => text.replace(/\D/g, '');
/** Chữ số đang hiện ở một ô; ô không có trên màn (cột trống bị ẩn sau khi tải lại) là chuỗi rỗng. */
const soTren = async o => (await o.count() ? chuSo(await o.innerText()) : '');
/** Rời ô như người dùng: bấm vào chỗ trống ở đầu sổ. */
const bamChoKhac = page => page.locator('.book-head').click({ position: { x: 5, y: 5 } });

/** Ô phí đầu tiên đang trống trên màn (ô có thể hiện sẵn số dự kiến của bảng chi phí). Cột trống đang ẩn thì bấm nút cột phí trống, như người dùng. */
async function oTrong(page, cacO) {
  const tim = async () => {
    const trong = new Set(await page.evaluate(() => [...document.querySelectorAll('td.fee.own[data-fee-target^="trip:"]')].filter(td => td.offsetWidth && !/\d/.test(td.textContent)).map(td => `${td.dataset.feeTarget} ${td.dataset.feeType}`)));
    return cacO.find(o => trong.has(`trip:${o.trip} ${o.loai}`)) ?? null;
  };
  const nut = page.locator('.fee-cols-toggle[aria-pressed="false"]').first();
  const o = await tim();
  if (o || !await nut.count()) return o;
  await nut.click();
  return tim();
}

/** Trang đã nhận trả lời cho mọi lệnh và vẽ lại sổ (CHO-GHI-01). */
async function yen(page, han = 45_000) {
  let hen;
  const muon = new Promise((_, hong) => { hen = setTimeout(() => hong(Error(`trang chưa ghi xong sau ${han / 1000} giây`)), han); });
  const xong = page.evaluate(() => window.SoKhachV7Api.idle());
  xong.catch(() => {});
  try { await Promise.race([xong, muon]); } finally { clearTimeout(hen); }
}

/** Câu lỗi không kèm chữ của sổ: dòng đầu, bỏ địa chỉ, phần trong nháy và số dài. */
const gonLoi = (error, goc) => String(error?.message ?? error).split('\n')[0].replaceAll(goc, '<bản thử>').replace(/"[^"]*"|'[^']*'/g, '"…"').replace(/\d[\d.]{4,}/g, '#');

// Mỗi việc: `lam` gõ như người dùng, `kiem` trả các chỗ sai sau khi đã tải lại trang, `go` gỡ ra bằng chính giao diện.
const VIEC = {
  phi: {
    ten: `Phụ phí ${PHI}: gõ rồi bấm chỗ khác`, lenh: ['/api/v7/trips/fees/set'],
    async lam(page, o) { await oPhi(page, o).click(); await page.keyboard.type(String(PHI)); await bamChoKhac(page); },
    async kiem(page, o, truoc, sau) {
      const cu = timChuyen(truoc, o.trip), moi = timChuyen(sau, o.trip), them = BigInt(moi.amount_vnd) - BigInt(cu.amount_vnd);
      const khoan = (moi.fee_lines ?? []).filter(line => Number(line.fee_type_id) === o.loai).map(line => line.amount_vnd);
      return [khoan.length === 1 && khoan[0] === String(PHI) || 'khoản phí trong sổ không đúng số vừa gõ',
        them >= PHI || 'Thành tiền của chuyến không tăng theo khoản phí',   // sổ tính VAT thì tăng hơn số gõ
        cuoiThang(sau, o.month) - cuoiThang(truoc, o.month) === them || 'nợ cuối tháng không tăng đúng bằng phần Thành tiền tăng',
        await soTren(oPhi(page, o)) === String(PHI) || 'tải lại trang thì ô phí không còn số vừa gõ'];
    },
    async go(page, o) { await oPhi(page, o).click(); await page.keyboard.press('Delete'); await page.keyboard.press('Enter'); },
  },
  gia: {
    ten: `Đơn giá tăng ${THEM_GIA}: gõ rồi bấm chỗ khác`, lenh: ['/api/v7/trips/price'],
    async dat(page, o, gia) { await oGia(page, o).click(); await page.keyboard.type(String(gia)); await bamChoKhac(page); },
    lam(page, o, truoc) { return this.dat(page, o, BigInt(timChuyen(truoc, o.trip).unit_price_vnd) + THEM_GIA); },
    async kiem(page, o, truoc, sau) {
      const cu = timChuyen(truoc, o.trip), moi = timChuyen(sau, o.trip), them = BigInt(moi.amount_vnd) - BigInt(cu.amount_vnd);
      return [BigInt(moi.unit_price_vnd) - BigInt(cu.unit_price_vnd) === THEM_GIA || 'đơn giá trong sổ không đúng số vừa gõ',
        them >= THEM_GIA || 'Thành tiền của chuyến không tăng theo đơn giá',
        cuoiThang(sau, o.month) - cuoiThang(truoc, o.month) === them || 'nợ cuối tháng không tăng đúng bằng phần Thành tiền tăng',
        await soTren(oGia(page, o)) === moi.unit_price_vnd || 'tải lại trang thì ô đơn giá không còn số vừa gõ'];
    },
    go(page, o, truoc) { return this.dat(page, o, timChuyen(truoc, o.trip).unit_price_vnd); },
  },
  thu: {
    ten: `Phiếu thu ${THU}: ghi rồi hủy`, lenh: ['/api/v7/receipts'], thangNay: true,
    async lam(page) {
      await page.locator('.entry-open').first().click();
      await page.locator('.receipt-amount').fill(String(THU));
      await page.locator('.receipt-reference').fill(GHI_CHU);
      await page.locator('.entry-today').click();   // ô Ngày thu để trống (SO-KHACH-MOT-TO-01)
      await page.locator('.entry-next').click();
      await page.locator('.receipt-save').click();
      await page.locator('.entry-review .receipt-save').waitFor({ state: 'hidden' });
    },
    phieu(truoc, sau) { const cu = new Set(truoc.receipts.map(row => row.pid)); return sau.receipts.filter(row => !cu.has(row.pid) && row.voided_by_event == null); },
    async kiem(page, o, truoc, sau) {
      const moi = this.phieu(truoc, sau);
      return [moi.length === 1 && moi[0].amount_vnd === String(THU) && moi[0].reference === GHI_CHU || 'phiếu trong sổ không đúng phiếu vừa ghi',
        cuoiThang(truoc, o.month) - cuoiThang(sau, o.month) === THU || 'nợ cuối tháng không giảm đúng số tiền thu',
        moi.length === 1 && await dongPhieu(page, moi[0].pid).count() === 1 || 'tải lại trang thì không thấy phiếu vừa ghi'];
    },
    async go(page, o, truoc, sau) {
      for (const { pid } of this.phieu(truoc, sau)) {
        await dongPhieu(page, pid).click();
        await page.locator('.cn-menu-item', { hasText: 'Hủy phiếu' }).click();
        await page.locator('.row-ask-reason-input').fill(GHI_CHU);
        await page.locator('.row-ask-yes:not([disabled])').click();
        await page.locator('.row-ask').waitFor({ state: 'detached' });
      }
    },
  },
};

/** Chạy các việc trên bản thử ở `goc`. Trả { so, ketQua: [{ viec, ten, loi, giay }] }; ném lỗi khi không được phép ghi. */
async function thuGhi(browser, goc, { so = null, viec = Object.keys(VIEC), banSua = false, han = 20_000, bao = () => {} } = {}) {
  const khoa = { goc, so, banSao: false }, luot = { ghi: [], la: [], thay: new Set() };
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', reducedMotion: 'reduce', serviceWorkers: 'block' });
  /** Đọc sổ thẳng từ máy chủ, không qua trang. Mỗi lượt đọc là một lần hỏi lại máy chủ có phải bản sao không. */
  const docSo = async id => {
    khoa.banSao = false;
    const response = await context.request.get(`${goc}/api/v7/ledger?customer=${id}`, { timeout: 60_000 });
    if (response.status() !== 200) throw Error(`máy chủ trả ${response.status()} khi đọc sổ ${id}`);
    const ledger = await response.json();
    if (ledger.real_copy !== true) throw Error('máy chủ này không tự nhận là bản sao (real_copy): dừng, không gõ gì');
    khoa.banSao = true;
    return ledger;
  };
  const chonSo = async () => {
    const { customers } = await (await context.request.get(`${goc}/api/v7/customers`, { timeout: 60_000 })).json();
    let duPhong = null;   // ưu tiên sổ có chuyến gõ được ở tháng hiện tại; không có thì sổ đầu tiên gõ được ở tháng cũ
    for (const { id } of customers.filter(row => row.status === 'active').slice(0, TOI_DA_SO)) {
      const ledger = await docSo(id), [moiNhat] = chonO(ledger);
      if (moiNhat?.month === ledger.today_month) return id;
      if (moiNhat) duPhong ??= id;
    }
    if (duPhong) return duPhong;
    throw Error(`không sổ nào trong ${TOI_DA_SO} sổ đầu có chuyến gõ thử được: chọn sổ bằng --so`);
  };
  const moTrang = async (page, month) => {
    await page.goto(`${goc}/${TRANG}?customer=${khoa.so}&month=${month.slice(0, 7)}`, { waitUntil: 'load', timeout: 60_000 });
    await page.waitForFunction(() => document.querySelector('.book-head') && document.querySelector('#customer-count')?.textContent, null, { timeout: 60_000 });
    // Không có gói của worktree thì mọi kết quả bên dưới là của bản đang chạy trên bản thử, không phải của bản sửa.
    if (banSua && !luot.thay.has(GOI)) throw Error(`trang không nạp ${GOI} của worktree`);
    await yen(page);
  };
  try {
    await context.route('**/*', route => {
      const request = route.request(), url = request.url(), duong = new URL(url).pathname;
      let body = null;
      if (request.method() !== 'GET') try { body = request.postDataJSON(); } catch { /* thân không phải JSON: xetLuot chặn */ }
      const xet = xetLuot({ method: request.method(), url, body }, khoa);
      if (xet === 'la') luot.la.push(duong);
      if (xet !== 'di') return route.abort();
      if (body) luot.ghi.push(duong);
      const file = path.join(PREVIEW, path.basename(duong)), type = { '.css': 'text/css', '.js': 'text/javascript', '.html': 'text/html' }[path.extname(file)];
      if (banSua && type && !duong.startsWith('/api/') && fs.existsSync(file)) {
        luot.thay.add(path.basename(file));
        return route.fulfill({ status: 200, body: fs.readFileSync(file), headers: { 'Content-Type': `${type}; charset=utf-8` } });
      }
      return route.continue();
    });
    khoa.so = so ?? await chonSo();
    const page = await context.newPage(), ketQua = [];
    page.setDefaultTimeout(han);
    page.on('pageerror', () => { luot.la.push('lỗi JS trên trang'); });
    for (const ten of viec) {
      const v = VIEC[ten], loi = [], batDau = Date.now(), buoc = { ten: 'mở sổ' };
      luot.la.length = 0;
      let truoc = null, o = null, daGo = false;
      const soLenh = duong => luot.ghi.filter(item => duong.includes(item)).length;
      try {
        truoc = await docSo(khoa.so);
        const cacO = v.thangNay ? [{ month: truoc.today_month }] : chonO(truoc);
        if (!cacO.length) throw Error(`sổ ${khoa.so} không có chuyến gõ thử được`);
        await moTrang(page, cacO[0].month);
        o = v.thangNay ? cacO[0] : await oTrong(page, cacO);
        if (!o) throw Error('không ô phí trống nào đang hiện trên màn');
        luot.ghi.length = 0;
        buoc.ten = 'gõ';
        daGo = true;
        await v.lam(page, o, truoc);
        await yen(page);
        if (soLenh(v.lenh) !== 1) loi.push(`trang gửi ${soLenh(v.lenh)} lệnh ghi, phải đúng 1`);
        buoc.ten = 'tải lại và kiểm';
        const sau = await docSo(khoa.so);
        await moTrang(page, o.month);
        loi.push(...(await v.kiem(page, o, truoc, sau)).filter(item => item !== true));
      } catch (error) { loi.push(`dừng ở bước ${buoc.ten}: ${gonLoi(error, goc)}`); }
      // Gỡ luôn chạy, kể cả khi bước trên hỏng; mỗi lần gỡ đọc lại sổ từ máy chủ, không tin trạng thái của trang.
      for (let lan = 0; daGo; lan += 1) {
        try {
          const nay = await docSo(khoa.so);
          if (dauTien(nay) === dauTien(truoc)) break;
          if (lan === 2) { loi.push('gỡ xong mà tiền của sổ chưa về như trước; lượt làm mới bản thử 04:30 sẽ xóa'); break; }
          await moTrang(page, o.month);
          await v.go(page, o, truoc, nay);
          await yen(page);
        } catch (error) {
          if (lan === 2) { loi.push(`chưa gỡ được (${gonLoi(error, goc)}); lượt làm mới bản thử 04:30 sẽ xóa`); break; }
        }
      }
      if (luot.la.length) loi.push(`chặn hoặc lỗi ngoài dự kiến: ${[...new Set(luot.la)].join(', ')}`);
      ketQua.push({ viec: ten, ten: v.ten, loi, giay: Math.round((Date.now() - batDau) / 1000) });
      bao(ketQua.at(-1));
    }
    return { so: khoa.so, ketQua };
  } finally { await context.close(); }
}

// ---- Lệnh ----
function docThamSo(argv) {
  const value = name => { const at = argv.indexOf(name); return at < 0 ? null : argv[at + 1] ?? ''; };
  const viec = value('--viec') === null ? Object.keys(VIEC) : value('--viec').split(',').map(item => item.trim()).filter(Boolean), so = value('--so');
  const loi = viec.filter(item => !Object.hasOwn(VIEC, item)).map(item => `Không có việc "${item}". Các việc: ${Object.keys(VIEC).join(', ')}.`);
  if (!viec.length) loi.push('--viec cần ít nhất một việc.');
  if (so !== null && !/^[1-9]\d*$/.test(so)) loi.push(`Mã sổ "${so}" không phải số.`);
  const co = ['--viec', '--so', '--ban-sua'];
  argv.forEach((item, at) => { if (!co.includes(item) && !['--viec', '--so'].includes(argv[at - 1])) loi.push(`Không hiểu "${item}". Lệnh chỉ nhận ${co.join(', ')}.`); });
  return { opts: { viec, so: so === null ? null : Number(so), banSua: argv.includes('--ban-sua') }, loi };
}

const bam = data => crypto.createHash('sha256').update(data).digest('hex');

async function main() {
  const { opts, loi } = docThamSo(process.argv.slice(2));
  if (!process.env.WEBDEBIT_WEB_URL) loi.push('Thiếu WEBDEBIT_WEB_URL (địa chỉ web thật, đặt ở biến môi trường của máy, không ghi vào repo).');
  if (loi.length) { loi.forEach(line => console.error(`LỖI: ${line}`)); process.exit(64); }
  const cho = lyDoCho(new Date(), cacLuotDeploy());
  if (cho) { console.error(`CHỜ: ${cho}. Chưa gõ gì; chạy lại sau.`); process.exit(75); }
  const goc = diaChiBanThu(process.env.WEBDEBIT_WEB_URL);
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    const goi = await (await context.request.get(`${goc}/${GOI}`, { timeout: 30_000 })).body();
    await context.close();
    const trung = bam(goi) === bam(fs.readFileSync(path.join(PREVIEW, GOI)));
    console.log(`Giao diện: ${opts.banSua ? 'lấy từ worktree này (--ban-sua)' : trung ? 'bản đang chạy trên bản thử, trùng worktree này' : 'bản đang chạy trên bản thử, KHÁC worktree này'}.`);
    const { so, ketQua } = await thuGhi(browser, goc, { ...opts, bao: item => console.log([`${item.loi.length ? 'HỎNG' : 'ĐẠT '} ${item.ten} (${item.giay} giây)`, ...item.loi.map(line => `       - ${line}`)].join('\n')) });
    const hong = ketQua.filter(item => item.loi.length).length;
    console.log(`\nSổ ${so} trên bản thử: ${ketQua.length - hong}/${ketQua.length} việc đạt. Đạt là số còn nguyên trong DB và trên màn sau khi tải lại, rồi đã gỡ sạch.`);
    if (hong) process.exitCode = 1;
  } catch (error) { console.error(`LỖI: ${gonLoi(error, goc)}`); process.exitCode = 70; } finally { await browser.close(); }
}

if (require.main === module) main();

module.exports = { chonO, dauTien, diaChiBanThu, docThamSo, gonLoi, lyDoCho, thuGhi, xetLuot, DUONG_GHI };
