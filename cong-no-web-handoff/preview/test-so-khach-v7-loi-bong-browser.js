/* Trình duyệt: chạy bóng lõi nhập liệu (so-khach-v7-loi-bong.js, NHAP-LIEU-01 chặng 2). Bật bóng thì lệnh ghi và chỗ con trỏ y hệt khi tắt.
 * Gói JS dựng trong bộ nhớ từ file nguồn, không đọc so-khach-v7-pack.js đã commit. Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { build } = require('../../scripts/build-so-khach-pack.js');
const { withPage, posts, settled, tripCell, legacyCell, nhapLoi } = require('./so-khach-v7-browser-world');

const BONG = 'so-khach-v7-loi-bong.js';
const doc = name => fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n');
const POLICY = 'arrows:commit,secondMove:hold';   // người gọi chọn; trang không có mặc định
// Chỗ để test âm cài lỗi: đầu hàm ghi nhận một lệnh của lõi.
const MOC = 'const ghiLoi = y => {';

const gia = (page, id) => page.locator(`td.editable[data-trip="${id}"][data-field="unit_price_vnd"]`);
const phi = (page, id) => page.locator(`td.fee.own[data-fee-target="trip:${id}"][data-fee-type="4"]`);
const dau = page => page.locator('.book-head').click({ position: { x: 5, y: 5 } });   // chỗ trống trên đầu sổ
const dung = page => page.evaluate(() => {
  const a = document.activeElement, td = a?.closest?.('.info-edit, td');
  return [a?.tagName, td?.closest('tr')?.dataset.row ?? null, td?.dataset.field ?? td?.dataset.feeType ?? null];
});

/** Một lượt nhập: giá và phí có Enter, rời ô, ngày, và sổ vẽ lại giữa lúc đang gõ. */
async function nhapThuong({ page, vet }) {
  const nghi = async () => { await settled(page); vet.push(await dung(page)); };
  const go = chu => page.keyboard.type(chu), enter = () => page.keyboard.press('Enter');

  await gia(page, 11).click(); await go('45000000'); await enter(); await nghi();
  await go('46000000'); await enter(); await nghi();                    // gõ thẳng vào ô đang đứng, ô chưa mở
  await phi(page, 11).click(); await go('300000'); await dau(page); await nghi();
  await phi(page, 12).click(); await go('400000'); await enter(); await nghi();
  await tripCell(page, 'event_date').click(); await go('17/09/2026'); await enter(); await nghi();

  let tha;
  const cong = new Promise(done => { tha = done; });
  await page.route('**/api/v7/trips/price', async route => { await cong; await route.continue(); });
  await gia(page, 11).click(); await go('47000000'); await enter();
  await go('4'); vet.push(await dung(page));
  tha();
  await page.waitForTimeout(200);                                        // trả lời và lần vẽ tới lúc đang gõ dở
  await go('8000000'); await enter(); await nghi();
}

/** Trả lệnh ghi, vết con trỏ và số đếm của bóng sau một kịch bản. */
async function chay({ bong = POLICY, sua = null, kichBan = nhapThuong, phiSan = [] } = {}) {
  const read = name => {
    const ma = doc(name);
    if (name !== BONG || !sua) return ma;
    assert.equal(ma.split(MOC).length, 2, 'mốc cài lỗi phải có đúng một chỗ');
    return ma.replace(MOC, `${MOC} ${sua}`);
  };
  const goi = build(read).js;
  let ra;
  await withPage(async ({ page, world }) => {
    const vet = [];
    await kichBan({ page, world, vet });
    await settled(page);
    ra ={ vet, lenh: posts(world).map(([url, { idempotency_key: _khoa, ...body }]) => [url, body]),
      bong: await page.evaluate(() => ({ bat: window.SoKhachV7LoiBong.bat, tong: window.SoKhachV7LoiBong.tong(),
        fetchGoc: String(window.fetch).includes('[native code]') })) };
  }, world => {
    const [first] = world.trips;
    world.feeColumns = [4];
    world.todayMonth = '2026-09-01';
    const phiDau = { fee_lines: phiSan.map(amount_vnd => ({ id: 701, fee_type_id: 4, amount_vnd, note: null })),
      other_fee_vnd: phiSan[0] ?? null, amount_vnd: String(BigInt(first.unit_price_vnd) + BigInt(phiSan[0] ?? 0)) };
    world.trips = [{ ...first, ...phiDau }, { ...first, id: 12, container: 'DEMU1234568', event_date: '2026-09-18', fee_lines: [] }];
    if (bong) world.query = `&loi-bong=${bong}`;
    world.beforeOpen = page => page.route('**/so-khach-v7-pack.js', route => route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: goi }));
  });
  return ra;
}

let tatBong;
const khiTat = () => (tatBong ??= chay({ bong: null }));

test('mặc định tắt: không bọc fetch, không đếm gì', async () => {
  const tat = await khiTat();
  assert.deepEqual(tat.bong, { bat: false, tong: null, fetchGoc: true });
  assert.ok(tat.lenh.length >= 7, `kịch bản chỉ gửi ${tat.lenh.length} lệnh`);
});

test('policy thiếu hay lạ thì bóng không bật', async () => {
  for (const bong of ['arrows:commit', `conflict:cell,${POLICY}`]) {   // thiếu khóa; khóa đã chốt nên nay là khóa lạ
    const sai = await chay({ bong });
    assert.deepEqual(sai.bong, { bat: false, tong: null, fetchGoc: true }, bong);
  }
});

test('bật bóng: lệnh ghi và con trỏ y hệt khi tắt, lõi ra đúng các lệnh đường cũ gửi', async () => {
  const [tat, bat] = [await khiTat(), await chay()];
  assert.deepEqual(bat.lenh, tat.lenh);
  assert.deepEqual(bat.vet, tat.vet);
  assert.equal(bat.bong.bat, true);
  assert.deepEqual(bat.bong.tong, { ...KHONG, khop: tat.lenh.length });
});

test('test âm: bóng gửi thêm một lệnh ghi thì phép so lệnh đỏ', async () => {
  const sua = "fetch('/api/v7/trips/info', { method: 'POST', body: JSON.stringify({ trip_id: 12, field: 'origin', value: 'x' }) }).catch(() => {});";
  const [tat, bat] = [await khiTat(), await chay({ sua })];
  assert.notDeepStrictEqual(bat.lenh, tat.lenh);
});

test('test âm: bóng đặt con trỏ thì phép so con trỏ đỏ', async () => {
  const sua = "setTimeout(() => document.querySelector('.month-chip')?.focus(), 0);";
  const [tat, bat] = [await khiTat(), await chay({ sua })];
  assert.notDeepStrictEqual(bat.vet, tat.vet);
});

test('bóng ném lỗi: đường nhập thật không đổi, lỗi chỉ được đếm', async () => {
  const [tat, hong] = [await khiTat(), await chay({ sua: "throw Error('hỏng cố ý');" })];
  assert.deepEqual(hong.lenh, tat.lenh);
  assert.deepEqual(hong.vet, tat.vet);
  assert.ok(hong.bong.tong.loiBong > 0);
});

// ---- Đường cũ và lõi: chỗ nào khớp, chỗ nào lệch (bóng chỉ đếm) ----
const KHONG = { khop: 0, saiO: 0, saiSo: 0, loiThua: 0, cuThua: 0, dungChen: 0, khongSo: 0, loiBong: 0 };
const goVao = async (page, cell, chu) => { await cell.click(); await page.keyboard.type(chu); };
const bam = (page, phim) => page.keyboard.press(phim);
const dongY = page => page.locator('.price-ask .price-yes').click();

/** Người khác thêm một chuyến vào giữa chuyến 11 và 12 sau khi Enter ở 11, trước khi gõ giá kế. */
async function chenChuyen({ page, world }) {
  let tha;
  const cong = new Promise(done => { tha = done; });
  await page.route('**/api/v7/trips/price', async route => { await cong; await route.continue(); });
  await goVao(page, gia(page, 11), '45000000');
  await bam(page, 'Enter');
  world.trips.push({ ...world.trips[1], id: 13, container: 'DEMU1234569', event_date: world.trips[0].event_date, fee_lines: [] });
  tha();
  await page.locator('tr[data-row="trip-13"]').waitFor();
  await settled(page);
}
const TINH_HUONG = [
  ['gõ giá rồi Tab', { khop: 1 }, async ({ page }) => { await goVao(page, gia(page, 11), '45000000'); await bam(page, 'Tab'); }],
  ['giá và phí của dòng sổ gốc', { khop: 2 }, async ({ page }) => {
    await goVao(page, legacyCell(page, 22, 'unit_price_vnd'), '91000000'); await bam(page, 'Enter'); await settled(page);
    await goVao(page, page.locator('td.fee.own[data-fee-target="legacy:22"][data-fee-type="4"]'), '300000'); await dau(page);
  }],
  ['dán hai giá rồi bấm Ghi', { khop: 2 }, async ({ page }) => {
    await gia(page, 11).evaluate((td, chu) => {
      const data = new DataTransfer();
      data.setData('text/plain', chu);
      td.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }, '45000000\n46000000');
    await page.locator('.paste-write').click();
  }],
  ['xóa trắng giá rồi rời ô', { khop: 1 }, async ({ page }) => { await gia(page, 11).click(); await bam(page, 'Delete'); await dau(page); }],
  ['gõ giá rồi Esc', {}, async ({ page }) => { await goVao(page, gia(page, 11), '45000000'); await bam(page, 'Escape'); }],
  ['xóa trắng phí rồi rời ô: cả hai cùng chờ hỏi', {}, async ({ page }) => { await phi(page, 11).click(); await bam(page, 'Delete'); await dau(page); }, ['200000']],
  // Số chờ hỏi tại ô: lõi hỏi bằng đúng các hàm đường cũ dùng.
  ['giá lạ chờ ở ô: cả hai cùng chưa gửi', {}, async ({ page }) => { await goVao(page, gia(page, 11), '45'); await bam(page, 'Enter'); }],
  ['giá lạ rồi "Vẫn ghi": cả hai cùng gửi', { khop: 1 }, async ({ page }) => {
    await goVao(page, gia(page, 11), '45'); await bam(page, 'Enter'); await gia(page, 11).click(); await dongY(page);
  }],
  ['giá lạ rồi phím Delete bỏ số chờ: không bên nào gửi', {}, async ({ page }) => {
    await goVao(page, gia(page, 11), '45'); await bam(page, 'Enter'); await gia(page, 11).click(); await bam(page, 'Delete');
  }],
  ['phí chờ xóa rồi "Xóa": cả hai cùng gửi', { khop: 1 }, async ({ page }) => {
    await phi(page, 11).click(); await bam(page, 'Delete'); await dau(page); await phi(page, 11).click(); await dongY(page);
  }, ['200000']],
  // Lệch đã biết (NHAP-LIEU-01 (11)), đếm riêng. Bấm chọn ô là lõi đi tiếp bình thường.
  ['chuyến chen vào lúc đang gõ: lõi dừng, đường cũ đi tiếp', { khop: 2, dungChen: 1 }, async (moi) => {
    const { page } = moi;
    await chenChuyen(moi);
    await page.keyboard.type('46000000'); await bam(page, 'Enter'); await settled(page);
    await goVao(page, gia(page, 11), '47000000'); await bam(page, 'Enter');
  }],
  ['chuyến chen vào, gõ xong bấm sang ô khác: số không bay theo vào ô đó', { khop: 1, dungChen: 1 }, async (moi) => {
    const { page } = moi;
    await chenChuyen(moi);
    await page.keyboard.type('46000000'); await gia(page, 11).click(); await dau(page);
  }],
  ['gõ lại đúng phí đang có: cả hai đường đều không gửi', {}, async ({ page }) => { await goVao(page, phi(page, 11), '200000'); await bam(page, 'Enter'); }, ['200000']],
  // Từ đây là các chỗ lệch thật.
  ['ngày sang tháng khác rồi giữ ngày cũ: lõi đã gửi trước câu hỏi', { loiThua: 1 }, async ({ page }) => {
    await goVao(page, tripCell(page, 'event_date'), '10/08/2026'); await bam(page, 'Enter');
    await page.locator('.move-no').click();
  }],
  ['mũi tên trong ô đang gõ rồi Esc: arrows=commit gửi, đường cũ bỏ', { loiThua: 1 }, async ({ page }) => {
    await goVao(page, gia(page, 11), '45000000'); await bam(page, 'ArrowDown'); await bam(page, 'Escape');
  }],
];
for (const [ten, mong, kichBan, phiSan] of TINH_HUONG) {
  // Đã bật lõi thì không còn đường cũ để chạy bóng so với.
  test(`bóng đếm: ${ten}`, { skip: nhapLoi && 'lõi đang là đường nhập thật' }, async () => {
    const { bong } = await chay({ kichBan, phiSan });
    assert.deepEqual(bong.tong, { ...KHONG, ...mong });
  });
}

test('mã chạy bóng không đặt con trỏ, không chặn sự kiện, không lưu hay in gì', () => {
  const cam = /\.(focus|blur|preventDefault|stopPropagation|stopImmediatePropagation|dispatchEvent)\s*\(|\b(console|localStorage|sessionStorage|XMLHttpRequest)\b|sendBeacon|\bfetch\s*\(/;
  assert.doesNotMatch(doc(BONG), cam);
});
