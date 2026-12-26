/* Trình duyệt (Playwright) cho hộp Debit note mẫu v4 (DEBIT-NOTE-03, specs/v7-debit-note.md Mẫu v4 → Luồng): màn rộng chọn ngay
 * trên thông tin sẽ in (DEBIT-THONG-TIN-IN-01), điện thoại theo luồng D; mẫu chọn theo cấu hình máy chủ (?debit= để xem thử), ba ô gõ tìm tên từ Thông tin cty, bảng có gì xuất nấy
 * (không ô xác nhận, chuyến chưa có giá in trống), Excel là nút chính, xong hiện lời nhắn, đổi tháng trong hộp, điện thoại gửi
 * Excel qua khung chia sẻ. Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { withPage, settled, clock } = require('./so-khach-v7-browser-world');
const v4 = require('./debit-note-v4.js');
const today = v4.dateText(clock);   // ngày phát hành = ngày xuất, giờ VN (VAT-DEBIT-01)

const config = { ...require('./debit-note-config-thu.js'), template: 'v4' };
// Đủ giá cho cả tháng 9: dòng sổ gốc OLDU0000001 có giá 40.000.000, số container đúng ISO 6346.
const priced = world => {
  world.debitConfig = config;
  world.legacy[0].current = { ...world.legacy[0].current, container: 'MAUU5500008', unit_price_vnd: '40000000', counted_vnd: '40000000' };
  world.legacy[1].current = { ...world.legacy[1].current, container: 'TSTU1000019' };
  world.trips[0] = { ...world.trips[0], container: 'TSTU1000024' };
};

// THONG-TIN-CTY-01: danh bạ khách và tài khoản nhận tiền từ Sheet thông tin khách hàng (dữ liệu giả).
const COMPANY = {
  available: true, read_at: '2026-11-12T07:05:00+00:00', counts: {},
  accounts: [
    { id: 'a000000000001', title: '(VND) NGAN HANG GIA', label: 'VND · NGAN HANG GIA', currency: 'VND', beneficiary: 'CONG TY GIA', address: null, bank: 'TEST BANK',
      bank_address: null, account: '1234567890', swift: null, lines: [] },
    { id: 'a000000000002', title: '(USD) BANK B', label: 'USD · BANK B', currency: 'USD', beneficiary: 'TEST CO', address: null, bank: 'BANK B',
      bank_address: null, account: '000123', swift: 'TESTVNVX', lines: [] },
  ],
  customers: [{ name: 'Cong Ty Phat Hanh', company: 'PHAT HANH CO.,LTD', rows: [21, 27], shipper: 'PHAT HANH CO.,LTD\nADD: 9 FAKE ST\nTAX CODE: 0000000009',
    invoice: 'CONG TY TNHH PHAT HANH', bank: '',
    header: { name: 'PHAT HANH CO.,LTD', address: '9 Đường Giả, Phường Giả', tax_id: '0000000009', tel: '028 000 000', email: 'ph@thu.test' } }],
};
const box = (page, kind) => page.locator(`.dn4-pick[data-kind="${kind}"]`);
const options = (page, kind) => box(page, kind).locator('.dn4-opt b').allInnerTexts();
// Màn rộng: bấm khối thông tin nào thì ô gõ tìm thả ngay dưới khối đó, danh sách thả sẵn.
const openPick = (page, kind) => page.locator(`.dn4-box[data-kind="${kind}"]`).click();
// Chữ của một khối, từng dòng: nhãn, tên, chi tiết.
const block = async (page, kind) => (await page.locator(`.dn4-box[data-kind="${kind}"]`).innerText()).split('\n').map(line => line.trim()).filter(Boolean);
const tableOf = page => page.locator('.dn4-table table');
// Hộp mở ra là bảng gọn; "Xem bản in" mới hiện tờ sẽ xuất.
const openSheet = async page => { await page.locator('.dn4-look').click(); await page.frameLocator('.debit-preview').locator('[data-page]').first().waitFor(); };
// Chọn một dòng như người dùng: bấm vào ô, gõ, nhấn chuột vào dòng (chọn lúc nhấn, trước khi ô mất chọn).
async function pick(page, kind, typed, text) {
  await openPick(page, kind);
  await page.locator(`#dn4-${kind}`).fill(typed);
  await box(page, kind).locator('.dn4-opt', { hasText: text }).first().dispatchEvent('mousedown');
}

// GIA-DON-VI-01 sửa đổi 26/12/2026: giá lạ chờ ở ô chưa vào sổ nên không vào file; không chặn xuất, chỉ nói ra.
test('Debit note v4: còn giá lạ chờ ở ô thì dòng chân nói "1 giá chưa ghi", không chặn; file mang số trong sổ; lọc kho khác thì không nhắc', async () => withPage(async ({ page }) => {
  await page.locator('tr[data-row="trip-11"] > td.unit-price').click();
  await page.keyboard.type('5000000');
  await page.keyboard.press('Enter');
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog'), foot = dialog.locator('.dn4-foot strong');
  await tableOf(page).waitFor();
  assert.equal(await foot.innerText(), '1 chuyến chưa có giá · 1 giá chưa ghi');
  assert.match(await dialog.locator('.debit-status').innerText(), /143\.000\.000 đ · 1 chuyến chưa có giá · 1 giá chưa ghi/);
  assert.equal(await dialog.locator('.debit-excel').isDisabled(), false);
  assert.match(await tableOf(page).locator('tr', { hasText: 'DEMU1234567' }).innerText(), /50\.000\.000/);
  await dialog.locator('[name="origin"]').selectOption({ label: 'Nơi C' });
  assert.doesNotMatch(await foot.innerText(), /giá chưa ghi/, 'giá chờ là của kho Nơi A');
  await dialog.locator('[name="origin"]').selectOption({ label: 'Nơi A' });
  assert.match(await foot.innerText(), /1 giá chưa ghi/);
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.locator('.debit-excel').click()]);
  const xml = fs.readFileSync(await download.path()).toString('utf8');
  assert.deepEqual([xml.includes('<v>50000000</v>'), xml.includes('<v>5000000</v>')], [true, false]);
}, world => { world.debitConfig = config; }));

test('Debit note v4: bảng có gì xuất nấy — chuyến chưa có giá không chặn, in trống; không ô xác nhận; Tải Excel xong hiện tên file và lời nhắn', async () => withPage(async ({ page, world }) => {
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  const view = page.frameLocator('.debit-preview');
  await tableOf(page).waitFor();
  assert.deepEqual(world.debitConfigReads, ['']);
  assert.equal(await dialog.locator('.debit-checks').isHidden(), true);
  assert.equal(await dialog.locator('.debit-ack, [name="number"], [name="issueDate"], [name="customer.legal"]').count(), 0);
  assert.equal(await dialog.locator('.debit-excel').isDisabled(), false);
  assert.equal(await dialog.locator('.debit-excel').innerText(), 'Tải Excel');
  assert.equal(await dialog.locator('.debit-print').innerText(), 'PDF');
  assert.equal(await dialog.locator('.debit-status').innerText(), '3 container · 143.000.000 đ · 1 chuyến chưa có giá');
  // Bảng gọn: chuyến chưa có giá mang nhãn, tổng và lời nhắc nằm ngay dưới bảng.
  assert.equal(await tableOf(page).locator('tr', { hasText: 'OLDU0000001' }).locator('.dn4-thieu').innerText(), 'Thiếu giá');
  assert.equal(await tableOf(page).locator('tfoot td').last().innerText(), '143.000.000');
  assert.equal(await dialog.locator('.dn4-foot strong').innerText(), '1 chuyến chưa có giá');
  await openSheet(page);
  const row = await view.locator('[data-row]', { hasText: 'OLDU0000001' }).innerText();
  assert.doesNotMatch(row, /\d{1,3}(,\d{3})+/);   // Unit price và Amount trống, không in 0
  assert.match(row, /Noi D(\n–){8}$/);             // bảy cột phí luôn in (DEBIT-NOTE-04) + Other fees, đều "–" (không có phí)
  assert.match(await view.locator('[data-total]').innerText(), /140,000,000(\s+–){7}\s+3,000,000\s+143,000,000/);
  assert.match(await view.locator('[data-blk="INFO"]').innerText(), new RegExp(`HTH-2609-001[\\s\\S]*${today}`));   // tên sổ không tận cùng bằng số: đuôi 001
  // Tiêu đề "DEBIT-tên sổ-tháng" (27/11/2026): tên sổ trên web bỏ dấu, chữ hoa.
  assert.equal(await view.locator('[data-title]').first().textContent(), 'DEBIT-KHACH THU SUA-SEP');
  assert.equal(await dialog.locator('.dn4-month').inputValue(), '2026-09');

  const [download] = await Promise.all([page.waitForEvent('download'), dialog.locator('.debit-excel').click()]);
  assert.equal(download.suggestedFilename(), 'Debit-Khach-Thu-Sua-Sep.xlsx');
  assert.equal(fs.readFileSync(await download.path()).subarray(0, 2).toString(), 'PK');
  assert.match(await dialog.locator('.dn4-done').innerText(), /Đã tải file Excel\s+Debit-Khach-Thu-Sua-Sep\.xlsx/);
  assert.equal(await dialog.locator('.dn4-msg').innerText(),
    'Gửi anh/chị debit note tháng 9/2026: 3 container, tổng 143.000.000 đ.\n您好，附上2026年9月账单：3个柜，合计143,000,000越南盾。');
  assert.equal(await view.locator('[data-total]').isVisible(), true);   // lời nhắn là thẻ nổi, tờ debit vẫn thấy
  await dialog.locator('.dn4-copy').click();
  await page.waitForFunction(() => document.querySelector('.dn4-copy').textContent === 'Đã copy');   // clipboard có thể treo tới 0,8 giây rồi chép dự phòng
  await page.keyboard.press('Escape');   // Esc lần đầu đóng lời nhắn, lần sau về bảng gọn, lần cuối đóng hộp
  assert.deepEqual([await dialog.locator('.dn4-done').isHidden(), await view.locator('[data-total]').isVisible()], [true, true]);
  await page.keyboard.press('Escape');
  assert.equal(await tableOf(page).isVisible(), true);
  await page.keyboard.press('Escape');
  assert.equal(await dialog.isHidden(), true);
  await settled(page);
  assert.deepEqual(world.requests, []);   // chỉ đọc
}, world => { world.debitConfig = config; }));

test('Debit note v4: đủ giá; In PDF dựng trang A4 ngang; ACCOUNT STATUS tùy chọn và nhớ theo sổ; không in tiếng Việt; ?debit=v3 về mẫu cũ', async () => withPage(async ({ page }) => {
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  const view = page.frameLocator('.debit-preview');
  await openSheet(page);
  assert.equal(await dialog.locator('.debit-status').innerText(), '3 container · 183.000.000 đ');
  const head = await view.locator('[data-reftop] > span > span:first-child').allInnerTexts();
  assert.deepEqual(head, ['No.', 'Container no.', 'Line', 'Shipper', 'Loading date', 'Loading place', 'POD', 'Unit price', 'Storage', 'Trucking',
    'Generator / electricity fee', 'Overstay', 'HC fee', 'Cancellation fee', 'AMD fee', 'Other fees', 'Amount']);
  assert.match(await view.locator('[data-total]').innerText(), /Total, 3 containers · 合计\s+180,000,000(\s+–){7}\s+3,000,000\s+183,000,000/);
  assert.equal(await dialog.locator('[name="accountStatus"]').isChecked(), false);
  assert.doesNotMatch(await view.locator('[data-blk="BOTTOM"]').innerText(), /ACCOUNT STATUS/);
  await dialog.locator('[name="accountStatus"]').check();
  assert.match(await view.locator('[data-blk="BOTTOM"]').innerText(), /\[Beneficiary\][\s\S]*ACCOUNT STATUS[\s\S]*This debit note · 本期账单\s+\d{2} [A-Z][a-z]{2} \d{4}\s+183,000,000/);
  assert.doesNotMatch(await view.locator('[data-page]').innerText(), /[À-ỹ]/u);
  await page.evaluate(() => {
    window.__printed = 0;
    const original = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get;
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { get() { const win = original.call(this); win.print = () => { window.__printed++; }; win.focus = () => {}; return win; } });
  });
  await dialog.locator('.debit-print').click();
  await settled(page);
  assert.equal(await page.evaluate(() => window.__printed), 1);
  const printed = await page.evaluate(() => { const target = document.querySelector('.debit-print-frame').contentDocument;
    return { pages: target.querySelectorAll('[data-page]').length, kind: target.querySelector('[data-page]').dataset.page, title: target.title,
      rows: target.querySelectorAll('[data-row]').length, page: [...target.styleSheets[0].cssRules].find(rule => rule.cssText.startsWith('@page')).cssText,
      inflate: target.querySelector('style').textContent.includes('html{-webkit-text-size-adjust:100%;text-size-adjust:100%}') }; });
  assert.deepEqual(printed, { pages: 1, kind: 'single', title: 'Debit-Khach-Thu-Sua-Sep', rows: 3, page: '@page { size: a4 landscape; margin: 0px; }', inflate: true });
  await dialog.locator('.debit-close').click();
  await page.locator('#thang-2026-09 .debit-open').click();
  assert.equal(await dialog.locator('[name="accountStatus"]').isChecked(), true);   // nhớ theo sổ
  await openSheet(page);
  // VAT 8% (VAT-DEBIT-01): chọn mức thì có cột VAT trước Amount, Amount gồm VAT; ACCOUNT STATUS tắt và khóa; nhớ theo sổ.
  assert.equal(await dialog.locator('[name="vat"]').inputValue(), '');
  await dialog.locator('[name="vat"]').selectOption('price');
  assert.equal(await dialog.locator('[name="accountStatus"]').isChecked(), false);
  assert.equal(await dialog.locator('[name="accountStatus"]').isDisabled(), true);
  assert.equal(await dialog.locator('.debit-status').innerText(), '3 container · 197.400.000 đ');
  const vatHead = await view.locator('[data-reftop] > span > span:first-child').allInnerTexts();
  assert.deepEqual(vatHead.slice(-3), ['Other fees', 'VAT 8%', 'Amount']);
  assert.match(await view.locator('[data-total]').innerText(), /180,000,000(\s+–){7}\s+3,000,000\s+14,400,000\s+197,400,000/);
  assert.doesNotMatch(await view.locator('[data-blk="BOTTOM"]').innerText(), /ACCOUNT STATUS/);
  await dialog.locator('[name="vat"]').selectOption('row');
  assert.equal(await dialog.locator('.debit-status').innerText(), '3 container · 197.640.000 đ');
  // Mức 10% (VAT-SO-03): 183.000.000 + 10%.
  await dialog.locator('[name="vat"]').selectOption('row10');
  assert.equal(await dialog.locator('.debit-status').innerText(), '3 container · 201.300.000 đ');
  assert.ok((await view.locator('[data-reftop] > span > span:first-child').allInnerTexts()).includes('VAT 10%'));
  await dialog.locator('[name="vat"]').selectOption('row');
  await dialog.locator('.debit-close').click();
  await page.locator('#thang-2026-09 .debit-open').click();
  assert.equal(await dialog.locator('[name="vat"]').inputValue(), 'row');   // nhớ theo sổ
  await dialog.locator('[name="vat"]').selectOption('');
  assert.equal(await dialog.locator('[name="accountStatus"]').isChecked(), true);   // bỏ VAT thì lựa chọn cũ trở lại
  await dialog.locator('.debit-close').click();

  await page.goto(page.url().replace(/&debit=v4|$/, '&debit=v3'));
  await page.locator('#thang-2026-09 .debit-open').click();
  await page.frameLocator('.debit-preview').locator('.dn-items').waitFor();   // mẫu v3 vẫn bật lại được
  assert.equal(await dialog.locator('[name="issuer.name"]').count(), 1);
}, priced));

test('Debit note v4: ?debit=v4 khi máy chủ chưa có cấu hình thì chặn và nêu lý do; không có ?debit thì vẫn mẫu v3', async () => withPage(async ({ page }) => {
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  await openSheet(page);
  assert.match(await dialog.locator('.debit-checks').innerText(), /Chưa xuất được: Không đọc được cấu hình debit note/);
  assert.equal(await dialog.locator('.debit-print').isDisabled(), true);
  assert.equal(await dialog.locator('.debit-excel').isDisabled(), true);
  await dialog.locator('.debit-close').click();
  await page.goto(page.url().replace('&debit=v4', ''));
  await page.locator('#thang-2026-09 .debit-open').click();
  await page.frameLocator('.debit-preview').locator('.dn-items').waitFor();
}, world => { world.query = '&debit=v4'; }));

test('Debit note v4: ba ô gõ tìm tên từ Thông tin cty (Đứng tên, Nhận tiền vào theo tên chủ tài khoản, Gửi cho); lọc bỏ dấu; Esc đóng danh sách; nhớ theo sổ', async () => withPage(async ({ page, world }) => {
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  const view = page.frameLocator('.debit-preview');
  await openSheet(page);
  assert.deepEqual(world.companyInfoReads, ['']);
  assert.equal(await page.locator('#dn4-issuer').inputValue(), 'DEMO LOGISTICS CO.,LTD');   // chưa chọn: theo cấu hình
  assert.equal(await page.locator('#dn4-account').inputValue(), 'Chưa chọn');
  assert.deepEqual(await block(page, 'account'), ['Nhận tiền vào', 'Chọn tài khoản', 'Để trống thì file in [Account no.]']);
  assert.match(await view.locator('[data-blk="LH"]').innerText(), /^DEMO LOGISTICS CO.,LTD[\s\S]*1 Demo Street/);

  // Nhận tiền vào: bấm vào thả cả danh sách, dòng chính là tên chủ tài khoản; gõ thì lọc, khớp tên lên trước.
  await openPick(page, 'account');
  assert.deepEqual(await options(page, 'account'), ['Chưa chọn', 'CONG TY GIA', 'TEST CO']);
  assert.deepEqual(await box(page, 'account').locator('.dn4-opt span').allInnerTexts(), ['Chứng từ in [Account no.]', 'TEST BANK · VND · 1 234 567 890', 'BANK B · USD · 000123']);
  await page.locator('#dn4-account').fill('test');
  assert.deepEqual(await options(page, 'account'), ['TEST CO', 'CONG TY GIA']);
  await page.keyboard.press('Escape');   // đóng danh sách, không đóng hộp
  assert.equal(await dialog.isVisible(), true);
  assert.equal(await box(page, 'account').locator('.dn4-list').isHidden(), true);
  assert.equal(await page.locator('#dn4-account').inputValue(), 'Chưa chọn');
  await page.keyboard.press('Enter');   // tiêu điểm về khối, Enter mở lại
  await page.locator('#dn4-account').fill('test');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#dn4-account').inputValue(), 'TEST CO');
  assert.deepEqual(await block(page, 'account'), ['Nhận tiền vào', 'TEST CO', '000123 USD', 'BANK B · SWIFT TESTVNVX']);
  const bottom = await view.locator('[data-blk="BOTTOM"]').innerText();
  assert.match(bottom, /Beneficiary 收款人\s+TEST CO/);
  assert.match(bottom, /USD Account 美元账号\s+000123/);
  assert.match(bottom, /SWIFT Code SWIFT代码\s+TESTVNVX/);
  // Mở ra rồi Enter ngay thì giữ lựa chọn (danh sách đứng ở dòng đang chọn, không ở "Chưa chọn"); mũi tên đi từ dòng đó.
  await openPick(page, 'account');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#dn4-account').inputValue(), 'TEST CO');
  await openPick(page, 'account');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#dn4-account').inputValue(), 'CONG TY GIA');
  assert.match(await view.locator('[data-blk="BOTTOM"]').innerText(), /VND Account 越南盾账号\s+1234567890/);

  // Đứng tên: gõ không dấu vẫn ra; đầu trang in theo công ty đó, bỏ dấu khi in.
  await pick(page, 'issuer', 'phat hanh', 'Cong Ty Phat Hanh');
  const head = await view.locator('[data-blk="LH"]').innerText();
  assert.match(head, /^PHAT HANH CO.,LTD/);
  assert.match(head, /9 Duong Gia, Phuong Gia · Tax ID 税号: 0000000009 · Tel 电话: 028 000 000 · Email 邮箱: ph@thu.test/);
  assert.match(await view.locator('[data-blk="INFO"]').innerText(), /\[Customer legal name & address\]/);   // không đụng BILL TO
  // Công ty đứng tên không có tài khoản ở cột ngân hàng: tài khoản cũ (của công ty khác) bỏ chọn và nêu lý do.
  assert.equal(await page.locator('#dn4-account').inputValue(), 'Chưa chọn');
  assert.deepEqual(await block(page, 'account'), ['Nhận tiền vào', 'Chọn tài khoản', 'Cong Ty Phat Hanh chưa có tài khoản ở cột ngân hàng trên Sheet.', 'Để trống thì file in [Account no.]']);
  await pick(page, 'account', 'gia', 'CONG TY GIA');
  await openPick(page, 'bill');
  await page.locator('#dn4-bill').fill('khong co');
  assert.equal(await box(page, 'bill').locator('.dn4-empty').innerText(), 'Không có tên này trong Thông tin cty.');
  await page.keyboard.press('Escape');
  await pick(page, 'bill', 'cong ty', 'Cong Ty Phat Hanh');
  assert.match(await view.locator('[data-blk="INFO"]').innerText(), /PHAT HANH CO.,LTD, 9 Duong Gia, Phuong Gia, Tax ID 0000000009/);
  assert.deepEqual(await block(page, 'bill'), ['Gửi cho', 'PHAT HANH CO.,LTD', '9 Duong Gia, Phuong Gia · MST 0000000009']);   // không dấu, đúng như file in
  await dialog.locator('.debit-close').click();

  await page.locator('#thang-2026-09 .debit-open').click();
  await openSheet(page);
  assert.deepEqual(await Promise.all(['issuer', 'account', 'bill'].map(kind => page.locator(`#dn4-${kind}`).inputValue())),
    ['Cong Ty Phat Hanh', 'CONG TY GIA', 'Cong Ty Phat Hanh']);   // nhớ theo sổ
  await dialog.locator('.debit-close').click();

  // Tài khoản đã nhớ mà Sheet bỏ đi thì coi như chưa chọn.
  world.companyInfo = { ...COMPANY, accounts: COMPANY.accounts.slice(1) };
  await page.locator('#thang-2026-09 .debit-open').click();
  await openSheet(page);
  assert.equal(await page.locator('#dn4-account').inputValue(), 'Chưa chọn');
  await settled(page);
  assert.deepEqual(world.requests, []);   // chỉ đọc
}, world => { priced(world); world.companyInfo = COMPANY; }));

// TAI-KHOAN-COT-E-01: tài khoản ở cột ngân hàng cùng khối là tài khoản của chính công ty đứng tên (dữ liệu giả).
const OWN = [
  { id: 'e000000000001', currency: 'CNY', beneficiary: 'MINI CO', address: null, bank: 'NH GIA CNY', bank_address: null, account: '7000007', swift: 'GIACVNVX' },
  { id: 'e000000000002', currency: 'USD', beneficiary: 'MINI COMPANY LIMITED', address: '1 FAKE ST', bank: 'NH GIA USD', bank_address: '2 DUONG',
    account: '8000 008', swift: 'GIAUVNVX' },
  { id: 'e000000000003', currency: 'USD', beneficiary: 'MINI CO', address: null, bank: 'BANK B HUNG VUONG', bank_address: null, account: '000 123', swift: 'TESTVNVX' },
];
const WITH_OWN = { ...COMPANY, customers: [...COMPANY.customers, { name: 'MINI', company: 'MINI COMPANY LIMITED', rows: [3, 16], shipper: 'MINI COMPANY LIMITED',
  invoice: 'CONG TY TNHH MINI', bank: '', header: { name: 'MINI COMPANY LIMITED', address: '1 Fake St', tax_id: '0000000011', tel: null, email: null }, accounts: OWN }] };

test('Debit note v4: chọn công ty đứng tên thì Nhận tiền vào tự lấy tài khoản USD cùng khối trên Sheet; tài khoản của khối lên đầu, bỏ số trùng; vẫn đổi được; nhớ theo sổ', async () => withPage(async ({ page }) => {
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  const view = page.frameLocator('.debit-preview');
  await openSheet(page);
  await pick(page, 'issuer', 'mini', 'MINI');
  assert.equal(await page.locator('#dn4-account').inputValue(), 'MINI COMPANY LIMITED');   // USD đầu tiên, bỏ qua CNY đứng trước
  assert.deepEqual(await block(page, 'account'), ['Nhận tiền vào', 'MINI COMPANY LIMITED', '8000 008 USD', 'NH GIA USD · SWIFT GIAUVNVX']);
  const bottom = await view.locator('[data-blk="BOTTOM"]').innerText();
  assert.match(bottom, /Beneficiary 收款人\s+MINI COMPANY LIMITED/);
  assert.match(bottom, /USD Account 美元账号\s+8000 008/);
  assert.match(await view.locator('[data-blk="LH"]').innerText(), /^MINI COMPANY LIMITED/);

  await openPick(page, 'account');
  assert.deepEqual(await options(page, 'account'), ['Chưa chọn', 'MINI CO', 'MINI COMPANY LIMITED', 'MINI CO', 'CONG TY GIA']);   // TEST CO trùng số …123 nên ẩn
  assert.deepEqual((await box(page, 'account').locator('.dn4-opt span').allInnerTexts()).slice(1, 3),
    ['NH GIA CNY · CNY · 7 000 007 · của MINI', 'NH GIA USD · USD · 8000 008 · của MINI']);
  await page.keyboard.press('Escape');
  await pick(page, 'account', 'cny', 'NH GIA CNY');   // vẫn đổi được
  assert.match(await view.locator('[data-blk="BOTTOM"]').innerText(), /CNY Account 人民币账号\s+7000007/);
  await dialog.locator('.debit-close').click();

  await page.locator('#thang-2026-09 .debit-open').click();
  await openSheet(page);
  assert.deepEqual(await Promise.all(['issuer', 'account'].map(kind => page.locator(`#dn4-${kind}`).inputValue())), ['MINI', 'MINI CO']);   // nhớ theo sổ

  // Về công ty theo cấu hình: tài khoản về theo cấu hình.
  await openPick(page, 'issuer');
  await box(page, 'issuer').locator('.dn4-opt').first().dispatchEvent('mousedown');
  assert.equal(await page.locator('#dn4-account').inputValue(), 'Chưa chọn');
  assert.equal((await block(page, 'account'))[1], 'Chọn tài khoản');
}, world => { priced(world); world.companyInfo = WITH_OWN; }));

test('Debit note v4: chưa bật Thông tin cty thì nêu lý do, ô chỉ còn lựa chọn theo cấu hình; vẫn xuất được', async () => withPage(async ({ page }) => {
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  await openSheet(page);
  assert.equal(await dialog.locator('.dn4-warn').innerText(), 'Máy chủ chưa đọc Sheet thông tin khách hàng.');
  await openPick(page, 'account');
  assert.deepEqual(await options(page, 'account'), ['Chưa chọn']);
  assert.equal(await dialog.locator('.debit-excel').isDisabled(), false);
}, priced));

test('Debit note v4: đổi tháng ngay trong hộp (các tháng có nút Debit note trên sổ)', async () => withPage(async ({ page }) => {
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  const view = page.frameLocator('.debit-preview');
  await openSheet(page);
  assert.deepEqual(await dialog.locator('.dn4-month option').evaluateAll(items => items.map(item => item.value)), ['2026-09', '2026-08']);
  await dialog.locator('.dn4-month').selectOption('2026-08');
  assert.match(await view.locator('[data-blk="INFO"]').innerText(), /HTH-2608-001[\s\S]*Aug 2026/);
  assert.equal(await dialog.locator('.debit-status').innerText(), '1 container · 70.000.000 đ');
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.locator('.debit-excel').click()]);
  assert.equal(download.suggestedFilename(), 'Debit-Khach-Thu-Sua-Aug.xlsx');
}, world => {
  priced(world);
  world.trips.push({ ...world.trips[0], id: 12, month: '2026-08-01', container: 'TSTU2000006', event_date: '2026-08-10', unit_price_vnd: '70000000', amount_vnd: '70000000' });
}));

// DEBIT-THONG-TIN-IN-01 (người dùng 24/12/2026: "this is bad design, not user friendly", chọn bản B): thông tin sẽ in chính là chỗ chọn.
// Giữ ý 23/12/2026 "nếu mà có nhiều chuyến … ng dùng phải di chuyển nhiều nơi để chọn nữa": mọi lựa chọn ở một vùng không trôi.
const LONG_BOOK = world => {
  priced(world);
  world.companyInfo = WITH_OWN;
  const base = world.trips[0];
  world.trips.push(...Array.from({ length: 24 }, (_, i) => ({ ...base, id: 200 + i, container: `TSTU3${String(100000 + i)}`, event_date: '2026-09-16', origin: i % 2 ? 'Kho A' : 'Kho B' })));
};
const CHIPS = ['.dn4-when', '.dn4-origin', '.dn4-vat', '.dn4-status'], BLOCKS = ['issuer', 'account', 'bill'].map(kind => `.dn4-box[data-kind="${kind}"]`);
const ZONE = [...CHIPS, '.dn4-look', '.debit-print', '.debit-excel', '.debit-close', ...BLOCKS];
const scrollTo = (page, top) => page.evaluate(to => { const el = document.querySelector('.dn4-table'); el.scrollTop = to; return el.scrollTop; }, top);
const sheetAt = (page, top) => page.evaluate(to => { const el = document.querySelector('.debit-preview').contentDocument.documentElement; if (to !== undefined) el.scrollTop = to; return el.scrollTop; }, top);

test('Debit note màn rộng: ba khối hiện trọn thông tin sẽ in, bấm khối nào đổi khối đó; cuộn bảng thì cả vùng chọn đứng yên; không lọt vào bản in', async () => withPage(async ({ page, world }) => {
  for (const size of [{ width: 1280, height: 560 }, { width: 1920, height: 950 }, { width: 800, height: 600 }]) {
    await page.setViewportSize(size);
    await page.evaluate(() => localStorage.clear());
    await page.locator('#thang-2026-09 .debit-open').click();
    const dialog = page.locator('.debit-dialog'), where = JSON.stringify(size);
    await tableOf(page).waitFor();
    // Mọi lựa chọn và nút nằm trọn trong màn, không gì đè lên; đầu hộp một hàng (dưới 1101px là hai).
    const zone = () => page.evaluate(names => names.map(name => {
      const item = document.querySelector(name), at = item.getBoundingClientRect(), top = document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2);
      return { name, left: Math.round(at.left), right: Math.round(at.right), top: Math.round(at.top), bottom: Math.round(at.bottom), hit: item.contains(top), whole: item.scrollWidth <= item.clientWidth + 1 };
    }), ZONE);
    const start = await zone(), chips = start.slice(0, 8), blocks = start.slice(8);
    assert.ok(start.every(item => item.hit && item.whole && item.left >= 0 && item.right <= size.width), `${where} ${JSON.stringify(start)}`);
    assert.ok(chips.every(item => item.bottom - item.top === 40), `${where} ${JSON.stringify(chips)}`);
    assert.equal(new Set(chips.map(item => item.top)).size, size.width > 1100 ? 1 : 2, where);
    assert.ok(new Set(blocks.map(item => item.top)).size === 1 && new Set(blocks.map(item => item.bottom)).size === 1 && blocks.every(item => Math.abs(item.right - item.left - (blocks[0].right - blocks[0].left)) <= 1), `${where} ${JSON.stringify(blocks)}`);
    assert.ok(await scrollTo(page, 9999) > 0, where);
    assert.deepEqual(await zone(), start, where);
    await scrollTo(page, 0);
    // Chỗ còn thiếu: nền vàng, nói phải làm gì và file sẽ in gì nếu để trống.
    assert.deepEqual([await block(page, 'issuer'), await block(page, 'account'), await block(page, 'bill')], [
      ['Đứng tên', 'DEMO LOGISTICS CO.,LTD', '1 Demo Street, Demo Ward, Ho Chi Minh City, Vietnam'],
      ['Nhận tiền vào', 'Chọn tài khoản', 'Để trống thì file in [Account no.]'], ['Gửi cho', 'Chọn khách', 'Để trống thì file in [Customer legal name & address]']], where);
    assert.deepEqual(await dialog.locator('.dn4-box').evaluateAll(items => items.map(item => item.classList.contains('is-empty'))), [false, true, true]);
    // Ô gõ thả liền dưới khối vừa bấm, danh sách trọn trong màn; Esc hoặc bấm lại khối đó thì đóng, hộp vẫn mở.
    for (const kind of ['issuer', 'account', 'bill']) {
      await openPick(page, kind);
      const fit = await page.evaluate(k => {
        const at = name => document.querySelector(name).getBoundingClientRect(), card = at(`.dn4-pick[data-kind="${k}"] .dn4-card`), box = at(`.dn4-box[data-kind="${k}"]`), panel = at('.debit-panel');
        return { inside: card.top >= 0 && card.bottom <= innerHeight && card.left >= panel.left && card.right <= panel.right + 1, focus: document.activeElement.id,
          under: Math.abs(card.top - box.bottom) <= 2 && card.left <= box.left + 1 && card.right >= box.right - 1 };
      }, kind);
      assert.deepEqual(fit, { inside: true, focus: `dn4-${kind}`, under: true }, `${where} ${kind}`);
      await page.keyboard.press('Escape');
      assert.equal(await box(page, kind).locator('.dn4-card').isHidden(), true);
      assert.deepEqual(await page.evaluate(() => [document.activeElement.dataset.kind, document.activeElement.getAttribute('aria-expanded')]), [kind, 'false']);
      await openPick(page, kind);
      await openPick(page, kind);
      assert.equal(await box(page, kind).locator('.dn4-card').isHidden(), true, `${where} ${kind}: bấm lại thì đóng`);
      await page.keyboard.press('Enter');   // tiêu điểm vẫn ở khối: bàn phím mở lại được
      assert.equal(await box(page, kind).locator('.dn4-card').isVisible(), true);
      await page.keyboard.press('Escape');
      assert.equal(await dialog.isVisible(), true);
    }
    await pick(page, 'issuer', 'mini', 'MINI');
    assert.deepEqual(await block(page, 'issuer'), ['Đứng tên', 'MINI COMPANY LIMITED', '1 Fake St · MST 0000000011'], where);
    assert.deepEqual(await block(page, 'account'), ['Nhận tiền vào', 'MINI COMPANY LIMITED', '8000 008 USD', 'NH GIA USD · SWIFT GIAUVNVX'], where);
    await dialog.locator('[name="vat"]').selectOption('row10');
    assert.equal(await dialog.locator('header').evaluate(el => el.scrollWidth <= el.clientWidth), true, where);
    await dialog.locator('.debit-close').click();
  }
  await page.setViewportSize({ width: 1280, height: 560 });
  await page.locator('#thang-2026-09 .debit-open').click();
  await page.evaluate(() => {
    const original = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get;
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { get() { const win = original.call(this); win.print = () => {}; win.focus = () => {}; return win; } });
  });
  await page.locator('.debit-print').click();
  await settled(page);
  assert.equal(await page.evaluate(() => document.querySelector('.debit-print-frame').contentDocument.querySelectorAll('button, select, input, table, [class*="dn4"]').length), 0);
  // Tờ liền chỉ có trên màn: bản in vẫn chia trang A4, trang nào cũng có số trang.
  assert.deepEqual(await page.evaluate(() => [...document.querySelector('.debit-print-frame').contentDocument.querySelectorAll('[data-page]')].map(item => [item.style.width, item.style.height, /Page \d of 2/.test(item.textContent)])),
    [['297mm', '210mm', true], ['297mm', '210mm', true]]);
  await settled(page);
  assert.deepEqual(world.requests, []);
}, LONG_BOOK));

test('Debit note màn rộng: bảng gọn bỏ cột phí trống và nói file in thêm mấy cột; "Xem bản in" hiện đúng tờ sẽ xuất, chọn tiếp ở đó được; Esc lùi từng bước', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1498, height: 875 });
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog'), view = page.frameLocator('.debit-preview');
  await tableOf(page).waitFor();
  assert.deepEqual(await tableOf(page).locator('thead th').allInnerTexts(), ['No.', 'Container no.', 'Line', 'Shipper', 'Loading date', 'Loading place', 'POD', 'Unit price', 'Other fees', 'Amount']);
  assert.deepEqual(await tableOf(page).locator('tfoot td').allInnerTexts(), ['3 container', '180.000.000', '3.000.000', '183.000.000']);
  assert.equal(await dialog.locator('.dn4-foot').innerText(), 'HTH-2609-001 · File in thêm 7 cột phí trống theo mẫu');
  assert.equal(await view.locator('[data-page]').isVisible(), false);
  // Kèm số dư: phép tính của khối ACCOUNT STATUS hiện ở dòng chân, cùng số với tờ in.
  await dialog.locator('[name="accountStatus"]').check();
  const balance = await dialog.locator('.dn4-balance').innerText();
  assert.match(balance, /^Nợ trước [\d.−]+ \+ kỳ này 183\.000\.000 .*− đã thu [\d.]+ = còn nợ [\d.−]+$/);
  const top = () => page.evaluate(() => Math.round(document.querySelector('.debit-panel').getBoundingClientRect().top)), before = await top();
  await openSheet(page);
  assert.equal(await dialog.locator('.dn4-look').innerText(), 'Về bảng gọn');
  assert.deepEqual([await tableOf(page).isVisible(), await dialog.locator('.dn4-hidden').isVisible()], [false, false]);
  assert.equal((await view.locator('[data-reftop] > span > span:first-child').allInnerTexts()).length, 17);
  assert.equal(await view.locator('[data-row]').count(), 3);
  assert.match(await view.locator('[data-total]').innerText(), /183,000,000$/);
  const outstanding = balance.match(/[\d.]+$/)[0].replaceAll('.', ',');
  assert.ok((await view.locator('[data-blk="BOTTOM"]').innerText()).includes(outstanding), outstanding);
  // Tờ trải hết bề ngang hộp, PAYMENT ngay dưới dòng tổng.
  const sheet = await page.evaluate(() => {
    const target = document.querySelector('.debit-preview').contentDocument, at = name => target.querySelector(name).getBoundingClientRect(), zoom = Number(target.querySelector('.debit-root').style.zoom), pane = target.documentElement.clientWidth;
    return { pages: target.querySelectorAll('[data-page]').length, side: Math.round(pane - at('[data-page]').width), table: Math.round(pane - at('[data-row]').width - 80 * zoom), gap: Math.round((at('[data-blk="BOTTOM"]').top - at('[data-total]').bottom) / zoom) };
  });
  assert.deepEqual([sheet.pages, Math.abs(sheet.side) <= 1, Math.abs(sheet.table) <= 1, sheet.gap <= 32], [1, true, true, true], JSON.stringify(sheet));
  await pick(page, 'bill', 'phat hanh', 'Cong Ty Phat Hanh');
  assert.match(await view.locator('[data-blk="INFO"]').innerText(), /PHAT HANH CO.,LTD, 9 Duong Gia, Phuong Gia, Tax ID 0000000009/);
  assert.equal(await view.locator('[data-page]').isVisible(), true);
  // Esc: đóng lời nhắn, về bảng gọn (hộp về đúng chỗ cũ), rồi mới đóng hộp. Bấm vào tờ (tiêu điểm trong khung) thì Esc vẫn vậy.
  await Promise.all([page.waitForEvent('download'), dialog.locator('.debit-excel').click()]);
  await page.keyboard.press('Escape');
  assert.deepEqual([await dialog.locator('.dn4-done').isHidden(), await view.locator('[data-page]').isVisible()], [true, true]);
  await view.locator('[data-row]').first().click();
  await page.keyboard.press('Escape');
  await tableOf(page).waitFor();
  assert.deepEqual([await top(), await dialog.locator('.dn4-look').innerText(), await page.evaluate(() => document.activeElement.className)], [before, 'Xem bản in', 'dn4-look']);
  await page.keyboard.press('Escape');
  assert.equal(await dialog.isHidden(), true);
  // Đang xem bản in mà đóng hẳn hộp: mở lại vẫn bắt đầu ở bảng gọn.
  await page.locator('#thang-2026-09 .debit-open').click();
  await openSheet(page);
  await dialog.locator('.debit-close').click();
  await page.locator('#thang-2026-09 .debit-open').click();
  await tableOf(page).waitFor();
  assert.equal(await dialog.locator('.dn4-look').innerText(), 'Xem bản in');
}, world => { priced(world); world.companyInfo = COMPANY; }));

// Người dùng 23/12/2026: "ko nên để full screen vậy, nên thu về giữa màn hình". Tháng 9 có 3 dòng, tháng 8 có 24 (cao hết mức cho phép).
const place = page => page.evaluate(names => {
  const at = name => document.querySelector(name).getBoundingClientRect(), panel = at('.debit-panel');
  return { top: panel.top, below: innerHeight - panel.bottom, left: panel.left, right: innerWidth - panel.right, width: panel.width, height: panel.height,
    empty: Math.round(panel.bottom - at('.dn4-foot').bottom + at('.dn4-foot').top - at('.dn4-table').bottom), zone: names.map(name => [at(name).left, at(name).top]) };
}, ['.dn4-when', '.dn4-origin', '.debit-excel', ...BLOCKS]);
const near = (a, b, off = 1.5) => Math.abs(a - b) <= off;
test('Debit note là hộp giữa màn, cao vừa bảng; tháng nhiều chuyến cao tới lề cho phép; lọc kho thì đầu hộp và ba khối đứng yên', async () => withPage(async ({ page }) => {
  const dialog = page.locator('.debit-dialog');
  for (const size of [{ width: 1919, height: 868 }, { width: 1280, height: 560 }]) {
    await page.setViewportSize(size);
    await page.locator('#thang-2026-09 .debit-open').click();
    await tableOf(page).waitFor();
    const say = (...values) => JSON.stringify([size, ...values]);
    const small = await place(page);
    assert.ok(near(small.left, small.right) && near(small.top, small.below) && small.width === Math.min(1400, size.width - 24), say(small));
    assert.ok(small.top >= 16 && small.empty <= 1, say(small));
    if (size.width > 1600) assert.ok(small.top > 200, say(small));
    // Sang tháng nhiều chuyến: hộp cao tới lề cho phép, không tràn màn.
    await dialog.locator('.dn4-month').selectOption('2026-08');
    const large = await place(page);
    if (size.height < 600) assert.ok(near(large.top, 16) && near(large.below, 16), say(large));
    else assert.ok(large.top >= 16 && large.below >= 16 && large.height > small.height, say(large));
    // Lọc một kho: bảng ngắn lại, mép trên và cả vùng chọn không chạy khỏi con trỏ.
    await dialog.locator('[name="origin"]').selectOption({ label: 'Kho B' });
    const one = await place(page);
    assert.ok(near(one.top, large.top) && one.empty <= 1 && one.height < large.height, say(large, one));
    assert.ok(one.zone.every(([left, top], i) => near(left, large.zone[i][0], i === 1 ? 6 : 1.5) && near(top, large.zone[i][1])), say(large, one));
    // Đổi tháng là chứng từ khác: lại ở giữa màn.
    await dialog.locator('.dn4-month').selectOption('2026-09');
    assert.ok(near((await place(page)).top, small.top), say(small, await place(page)));
    await dialog.locator('.debit-close').click();
  }
}, world => {
  priced(world);
  const base = { ...world.trips[0], month: '2026-08-01', event_date: '2026-08-10', unit_price_vnd: '70000000', amount_vnd: '70000000' };
  world.trips.push(...Array.from({ length: 24 }, (_, i) => ({ ...base, id: 200 + i, container: `TSTU3${100000 + i}`, origin: i % 12 ? 'Kho A' : 'Kho B' })));
}));

test('Debit note màn rộng: Tab đi hết vùng chọn theo thứ tự nhìn, ô nào cũng có viền; bấm ra nền chỉ đóng hộp khi không phải để đóng danh sách hay đang bôi đen chữ', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1919, height: 868 });
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  await tableOf(page).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.className.includes('debit-excel')), true);
  await dialog.locator('.dn4-month').focus();
  for (const [i, name] of ZONE.entries()) {
    if (i) await page.keyboard.press('Tab');
    assert.deepEqual(await page.evaluate(at => [document.querySelector(at).contains(document.activeElement), getComputedStyle(document.activeElement).outlineStyle], name), [true, 'solid'], name);
  }
  await page.keyboard.press('Tab');   // hết vùng chọn thì quay về đầu, không ra khỏi hộp
  assert.equal(await page.evaluate(() => document.activeElement.className), 'dn4-month');
  // Tab trong ô gõ: đóng danh sách, sang khối kế.
  await openPick(page, 'issuer');
  await page.keyboard.press('Tab');
  assert.deepEqual([await box(page, 'issuer').locator('.dn4-card').isHidden(), await page.evaluate(() => document.activeElement.dataset.kind)], [true, 'account']);
  await openPick(page, 'bill');
  await page.mouse.click(60, 700);
  assert.deepEqual([await box(page, 'bill').locator('.dn4-card').isHidden(), await dialog.isVisible()], [true, true]);   // cú bấm này chỉ đóng danh sách
  await openPick(page, 'bill');
  await page.locator('#dn4-bill').fill('phat hanh');
  const typing = await page.locator('#dn4-bill').boundingBox();
  await page.mouse.move(typing.x + 60, typing.y + 20); await page.mouse.down(); await page.mouse.move(60, typing.y + 20); await page.mouse.up();
  assert.equal(await dialog.isVisible(), true);
  await page.keyboard.press('Escape');
  await page.mouse.click(60, 700);
  assert.equal(await dialog.isHidden(), true);
}, world => { priced(world); world.companyInfo = COMPANY; }));

test('Debit note màn rộng, tháng nhiều chuyến: cuộn bảng hay tờ in thì tên cột và dòng tổng đứng yên như Freeze Panes, đổi lựa chọn giữa chừng vẫn đứng ở dòng đang xem', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  await page.locator('#thang-2026-09 .debit-open').click();
  await tableOf(page).waitFor();
  // Hàng tên cột và dòng tổng so với khung bảng; dòng chuyến không hiện xuyên qua hai hàng đứng yên.
  const look = () => page.evaluate(() => {
    const pane = document.querySelector('.dn4-table'), frame = pane.getBoundingClientRect(), at = name => pane.querySelector(name).getBoundingClientRect();
    const solid = name => { const box = at(name), hit = document.elementFromPoint(box.left + 30, box.top + box.height / 2); return pane.querySelector(name).contains(hit) && getComputedStyle(pane.querySelector(name)).backgroundColor !== 'rgba(0, 0, 0, 0)'; };
    return { at: Math.round(pane.scrollTop), head: Math.round(at('thead th').top - frame.top), total: Math.round(frame.bottom - at('tfoot td').bottom), solid: solid('thead th:nth-child(3)') && solid('tfoot td'), across: pane.scrollWidth - pane.clientWidth };
  });
  const top = await look();
  assert.deepEqual(top, { at: 0, head: 0, total: 0, solid: true, across: 0 });
  await page.keyboard.press('PageDown');   // tiêu điểm đang ở nút Tải Excel, không cần bấm vào bảng trước
  const middle = await look();
  assert.ok(middle.at > 100 && middle.head === 0 && middle.total === 0 && middle.solid, JSON.stringify(middle));
  await pick(page, 'issuer', 'mini', 'MINI');
  assert.equal((await block(page, 'account'))[2], '8000 008 USD');
  assert.equal((await look()).at, middle.at);
  // Tờ in: cũng vậy, và Page Down cuộn tờ.
  await openSheet(page);
  const paper = () => page.evaluate(() => {
    const target = document.querySelector('.debit-preview').contentDocument, tall = target.documentElement.clientHeight, at = name => target.querySelector(name).getBoundingClientRect();
    return { head: Math.round(at('[data-reftop]').top), total: Math.round(tall - at('[data-total]').bottom), pay: Math.round(tall - at('[data-blk="BOTTOM"]').bottom) };
  });
  const first = await paper();
  assert.ok(first.head > 100 && first.total === 0 && first.pay < 0, JSON.stringify(first));
  await page.keyboard.press('PageDown');
  const next = await paper();
  assert.ok(await sheetAt(page) > 100 && next.head === 0 && next.total === 0, JSON.stringify(next));
  for (let i = 0; i < 12; i++) await page.keyboard.press('PageDown');
  assert.ok((await paper()).pay >= 0, JSON.stringify(await paper()));
  // Đổi tháng: chứng từ khác nên cả bảng lẫn tờ về đầu, con trỏ bàn phím vẫn ở ô Tháng.
  await page.locator('.dn4-month').focus();
  await page.locator('.dn4-month').selectOption('2026-08');
  await page.locator('.dn4-month').selectOption('2026-09');
  assert.equal(await sheetAt(page), 0);
  await page.locator('.dn4-look').click();
  assert.equal((await look()).at, 0);
  // Thu còn cỡ điện thoại rồi mở rộng lại: lựa chọn giữ nguyên, các ô về đúng bố cục của cỡ màn.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => !document.querySelector('.dn4.is-wide'));
  assert.deepEqual([await page.locator('#dn4-account').isVisible(), await page.locator('#dn4-account').inputValue(), await tableOf(page).isVisible(), await page.locator('.dn4-look').isVisible()], [true, 'MINI COMPANY LIMITED', false, false]);
  await page.setViewportSize({ width: 1280, height: 560 });
  await page.waitForFunction(() => document.querySelector('.dn4.is-wide'));
  assert.equal(await page.locator('#dn4-account').isHidden(), true);
  assert.equal((await block(page, 'issuer'))[1], 'MINI COMPANY LIMITED');
  // Đang xem bản in mà thu còn cỡ điện thoại: tờ thu nhỏ của điện thoại như lúc chưa bấm; rộng lại thì vẫn ở bản in.
  const phoneSheet = () => page.locator('.debit-body').evaluate(el => [getComputedStyle(el).position, el.offsetHeight]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => !document.querySelector('.dn4.is-wide'));
  const usual = await phoneSheet();
  await page.setViewportSize({ width: 1280, height: 560 });
  await page.waitForFunction(() => document.querySelector('.dn4.is-wide'));
  await openSheet(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => !document.querySelector('.dn4.is-wide'));
  assert.deepEqual(await phoneSheet(), usual);
  await page.setViewportSize({ width: 1280, height: 560 });
  await page.waitForFunction(() => document.querySelector('.dn4.is-wide'));
  assert.equal(await page.frameLocator('.debit-preview').locator('[data-page]').isVisible(), true);
  await page.locator('.dn4-look').click();
  await tableOf(page).locator('tbody td').nth(1).click();   // bấm vào bảng rồi Esc vẫn đóng hộp
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.debit-dialog').isHidden(), true);
}, world => {
  LONG_BOOK(world);
  world.trips.push({ ...world.trips[0], id: 998, month: '2026-08-01', container: 'TSTU2000006', event_date: '2026-08-02' });
}));

test('Debit note màn rộng: sổ dùng đủ bảy cột phí ở 1280 thì bảng cuộn ngang mà cột Amount và tổng tiền luôn thấy trọn', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  await page.locator('#thang-2026-09 .debit-open').click();
  await tableOf(page).waitFor();
  const cells = await page.evaluate(() => {
    const doc = { rows: [{ no: 1, feeOnly: false, container: 'TSTU1000019', line: 'COSCO', shipper: 'CONG TY TNHH XUAT NHAP KHAU TRAI CAY THU NGHIEM', date: '2026-09-04', place: { text: 'Binh Phuoc', cn: '平福省' }, pod: { text: 'Shekou', cn: '深圳蛇口港' },
      cells: Object.fromEntries(['LUMP_SUM', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'VAT'].map(code => [code, 12345678n])), amount: 999999999999n }], showPlaceCn: true,
    columns: ['LUMP_SUM', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'VAT'].map(code => ({ code, en: code === 'C' ? 'Generator / electricity fee' : `Fee ${code}` })), total: { count: 1, cells: {}, amount: 999999999999n } };
    const pane = document.querySelector('.dn4-table');
    pane.innerHTML = DebitNoteV4Bang.table(doc);
    DebitNoteV4Bang.fit(pane);
    const frame = pane.getBoundingClientRect(), seen = [0, 9999].map(left => { pane.scrollLeft = left; return [...pane.querySelectorAll('tr > :last-child')].map(cell => { const at = cell.getBoundingClientRect(); return at.right <= frame.right + 1 && cell.contains(document.elementFromPoint(at.left + 4, at.top + at.height / 2)); }); });
    return { across: pane.scrollWidth > pane.clientWidth, seen: seen.flat() };
  });
  assert.equal(cells.across, true);
  assert.ok(cells.seen.every(Boolean), JSON.stringify(cells));
  // Sổ có tên tàu, cước tàu (15 cột) với nơi đóng dài: cỡ thường tràn hộp thì bảng tự khít lại, hẹp đi ít nhất 300px.
  // So bề ngang hẹp nhất của bảng trước và sau chứ không đo "vừa hộp": phông của máy Linux trên CI rộng hơn Segoe UI (cùng bảng 1.474 so với 1.276px),
  // còn phần hẹp đi thì như nhau. Vừa hộp 1400px với phông Windows đã đo trên sổ thật 24/12/2026.
  await page.setViewportSize({ width: 1498, height: 875 });
  const squeeze = await page.evaluate(() => {
    const codes = ['LUMP_SUM', 'TRUCKING', 'CUSTOMS', 'INLAND', 'OCEAN_FREIGHT', 'VAT'], names = ['Unit price', 'Trucking', 'Customs service', 'Inland transport', 'Ocean freight (paid by customer)', 'VAT 8%'];
    const row = { no: 1, feeOnly: false, container: 'TSTU1000019', vessel: 'INTERASIA THU NGHIEM N099', date: '2026-09-04', etd: '2026-09-05', eta: '2026-09-09', ocean: 24000000n, place: { text: 'KHO THU NGHIEM CHAU THANH - BEN TRE CU', cn: '' }, pod: { text: 'NANSHA GUA', cn: '' },
      cells: Object.fromEntries(codes.map(code => [code, 13500000n])), amount: 31600000n };
    const pane = document.querySelector('.dn4-table');
    pane.innerHTML = DebitNoteV4Bang.table({ vessel: true, showPlaceCn: true, rows: [row], columns: codes.map((code, i) => ({ code, en: names[i], memo: code === 'OCEAN_FREIGHT' })), total: { count: 1, cells: Object.fromEntries(codes.map(code => [code, 340000000n])), amount: 431600000n } });
    const table = pane.querySelector('table'), least = () => { table.style.width = 'min-content'; const width = table.offsetWidth; table.style.width = ''; return width; };
    const over = pane.scrollWidth > pane.clientWidth, loose = least();
    DebitNoteV4Bang.fit(pane);
    return { over, saved: loose - least() };
  });
  assert.ok(squeeze.over && squeeze.saved >= 300, JSON.stringify(squeeze));
}, priced));

// VAT-SO-03: mức VAT theo tháng. Đầu hộp và tờ phải cùng ghi mức của tháng đang xuất, kể cả vừa đổi sang tháng mức khác.
test('Debit note màn rộng: tháng mức 10% thì đầu hộp và tờ đều ghi 10%, đổi tháng thì ô VAT vẽ lại theo tháng đó; cả hàng vẫn trọn', async () => withPage(async ({ page }) => {
  const dialog = page.locator('.debit-dialog'), view = page.frameLocator('.debit-preview');
  const picked = () => dialog.locator('header [name="vat"] option:checked').innerText();
  const rates = async () => [(await picked()).match(/\d+%/g), (await view.locator('[data-reftop]').innerText()).match(/VAT \d+%/g)];
  for (const size of [{ width: 1265, height: 560 }, { width: 1920, height: 910 }]) {
    await page.setViewportSize(size);
    await page.locator('#thang-2026-09 .debit-open').click();
    await openSheet(page);
    assert.deepEqual(await rates(), [['10%'], ['VAT 10%']], JSON.stringify(size));
    assert.equal(await picked(), 'VAT 10% theo sổ');
    assert.equal(await dialog.locator('header [name="vat"]').getAttribute('title'), 'Theo sổ: 10% trên các khoản đã chọn. Đổi bằng nút VAT trên thanh bảng chuyến');
    const bar = await dialog.locator('header').evaluate(el => ({ fits: el.scrollWidth <= el.clientWidth && [...el.querySelectorAll('.dn4-vat select')].every(item => item.scrollWidth <= item.clientWidth), height: el.offsetHeight, rows: new Set([...el.querySelector('.dn4-bar').children].map(item => Math.round(item.getBoundingClientRect().top))).size }));
    assert.ok(bar.fits && bar.height < 64 && bar.rows === 1, `${JSON.stringify(size)} ${JSON.stringify(bar)}`);
    await dialog.locator('.dn4-month').selectOption('2026-08');
    assert.deepEqual(await rates(), [['8%'], ['VAT 8%']], JSON.stringify(size));
    assert.match(await dialog.locator('header [name="vat"]').getAttribute('title'), /^Theo sổ: 8% trên đơn giá/);
    // Tháng sổ không tính VAT: ô mở khóa về "Không VAT", tờ không có cột VAT; quay lại tháng có VAT thì khóa lại.
    await dialog.locator('.dn4-month').selectOption('2026-07');
    assert.deepEqual([await dialog.locator('header [name="vat"]').isDisabled(), await dialog.locator('header [name="vat"]').inputValue()], [false, '']);
    assert.doesNotMatch(await view.locator('[data-reftop]').innerText(), /VAT/);
    await dialog.locator('.dn4-month').selectOption('2026-09');
    assert.equal(await dialog.locator('header [name="vat"]').isDisabled(), true);
    assert.deepEqual(await rates(), [['10%'], ['VAT 10%']], JSON.stringify(size));
    await dialog.locator('.debit-close').click();
  }
}, world => {
  priced(world);
  world.trips.push({ ...world.trips[0], id: 998, month: '2026-08-01', event_date: '2026-08-02', vat_vnd: '4000000' }, { ...world.trips[0], id: 997, month: '2026-07-01', event_date: '2026-07-02' });
  world.vat = [{ from_month: '2026-08-01', base: 'price', rate_pct: 8 }, { from_month: '2026-09-01', base: 'custom', rate_pct: 10, price: true, other: false, except: [9] }];
}));

// Sổ không đặt VAT: người xuất tự chọn mức 10% ở đầu hộp thì tờ theo ngay.
test('Debit note màn rộng: tự chọn 10% ở đầu hộp thì cột trên tờ ghi 10%, không còn chữ 8% nào', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog'), view = page.frameLocator('.debit-preview');
  await openSheet(page);
  await dialog.locator('header [name="vat"]').selectOption({ label: 'VAT 10% giá + phí' });
  assert.match(await view.locator('[data-reftop]').innerText(), /VAT 10%/);
  assert.doesNotMatch(await view.locator('[data-page]').innerText(), /8%/);
  assert.doesNotMatch(await dialog.locator('header .dn4-vat').evaluate(el => [...el.querySelectorAll('[title], [aria-label]')].map(item => `${item.title} ${item.getAttribute('aria-label')}`).join(' ') + el.title), /8%/);
}, priced));

// DIEN-THOAI-DEBIT-01 + luồng D: dưới 760px hộp phủ cả màn; một hàng đầu (tên, tháng, ✕); xem trước thu nhỏ ở trên; ô chọn cuộn;
// nút Gửi Excel và PDF dính đáy; Gửi Excel mở khung chia sẻ của máy khi trình duyệt chia sẻ được file.
test('Debit note trên điện thoại 390px: xem trước ở trên vừa khung, nút dính đáy, Gửi Excel qua khung chia sẻ; 1280 về hộp giữa màn', async () => withPage(async ({ page, shot }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    window.__shared = [];
    navigator.canShare = data => Array.isArray(data?.files) && data.files.length === 1;
    navigator.share = async data => { window.__shared.push(data.files.map(file => [file.name, file.type, file.size > 0])); };
  });
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  const view = page.frameLocator('.debit-preview');
  await view.locator('[data-page]').first().waitFor();
  const at = selector => dialog.locator(selector).first().boundingBox();
  assert.deepEqual(await at('.debit-panel'), { x: 0, y: 0, width: 390, height: 844 });
  for (const name of ['.debit-excel', '.debit-print', '.debit-close', '.dn4-month', '#dn4-account']) {
    const item = await at(name);
    assert.ok(item.height >= 44 && item.x >= 0 && item.x + item.width <= 390, `${name} ${JSON.stringify(item)}`);
  }
  const [body, side, excel] = [await at('.debit-body'), await at('.dn4-side'), await at('.debit-excel')];
  assert.ok(body.y < side.y, 'xem trước ở trên các ô chọn');
  assert.ok(excel.y + excel.height <= 844 && excel.y > 700, `nút dính đáy ${JSON.stringify(excel)}`);
  assert.equal(await dialog.locator('.debit-excel').innerText(), 'Gửi Excel');
  assert.equal(await page.locator('#dn4-account').evaluate(el => getComputedStyle(el).fontSize), '16px');   // Safari không tự phóng to
  const fit = () => view.locator('.debit-root').evaluate(el => ({ zoom: el.style.zoom, fits: document.documentElement.scrollWidth <= document.documentElement.clientWidth }));
  const narrow = await fit();
  assert.ok(Number(narrow.zoom) > 0.2 && Number(narrow.zoom) < 0.6 && narrow.fits, JSON.stringify(narrow));
  assert.equal(await view.locator('style').first().evaluate(el => el.textContent.startsWith('html{-webkit-text-size-adjust:100%;text-size-adjust:100%}')), true);
  assert.ok(await dialog.locator('.dn4-origin > span').evaluate(el => el.innerText === 'Kho / Nơi đóng hàng' && el.offsetHeight < 28));   // nhãn trọn một dòng
  await shot('debit-note-dien-thoai-390');
  await dialog.locator('.debit-excel').click();
  await settled(page);
  assert.deepEqual(await page.evaluate(() => window.__shared), [[['Debit-Khach-Thu-Sua-Sep.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', true]]]);
  assert.match(await dialog.locator('.dn4-done').innerText(), /Đã mở khung gửi file/);
  await dialog.locator('.dn4-back').click();
  // Màn rộng: hộp giữa màn, tờ đọc được ở cỡ thật trở lên, nút về Tải Excel ở đầu hộp.
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForFunction(() => document.querySelector('.debit-excel').textContent === 'Tải Excel');
  assert.equal(await tableOf(page).isVisible(), true);
  await openSheet(page);
  const [panel, load] = [await at('.debit-panel'), await at('.debit-excel')];
  assert.ok(panel.x === 12 && panel.width === 1256 && Math.abs(panel.y * 2 + panel.height - 720) <= 2, JSON.stringify(panel));
  assert.ok(load.y - panel.y < 40);
  const wide = await fit();
  assert.ok(Number(wide.zoom) >= 1 && Number(wide.zoom) <= 1.5 && wide.fits, JSON.stringify(wide));
  // Màn 1920×1080 (Chrome còn 1920×910): tháng ít chuyến thì bản in vẫn thấy trọn cả tờ dưới ba khối, khỏi cuộn, kể cả khi có dải báo.
  assert.equal(await dialog.locator('.dn4-alerts .dn4-warn').isVisible(), true);
  await page.setViewportSize({ width: 1920, height: 910 });
  await page.waitForFunction(() => { const page = document.querySelector('.debit-preview').contentDocument.documentElement; return innerWidth === 1920 && page.scrollHeight <= page.clientHeight; });
  assert.ok(Number((await fit()).zoom) >= 1.08);
}, priced));

// DIEN-THOAI-DEBIT-01, bổ sung 13/11: khung iPhone 13 trong Safari (390×664, đã trừ thanh địa chỉ) — danh sách của ô dưới cùng không bị thanh
// nút đáy che: mở danh sách thì ẩn xem trước và thanh nút, ô lên đầu vùng cuộn, thấy trọn danh sách; chọn xong trả lại như cũ.
test('Debit note trên iPhone 390×664: danh sách "Gửi cho" thấy trọn, chọn xong hiện lại xem trước và nút Gửi Excel', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  await page.frameLocator('.debit-preview').locator('[data-page]').first().waitFor();
  const seen = kind => page.evaluate(k => {
    const list = document.querySelector(`#dn4-${k}-list`).getBoundingClientRect(), form = document.querySelector('.dn4-form').getBoundingClientRect();
    const bar = document.querySelector('.dn4-actions').getBoundingClientRect();
    const floor = bar.height ? Math.min(form.bottom, bar.top) : form.bottom;
    const pick = document.querySelector(`.dn4-pick[data-kind="${k}"]`).getBoundingClientRect();
    return { top: list.top, bottom: list.bottom, floor, lift: pick.top - form.top, options: document.querySelectorAll(`#dn4-${k}-list .dn4-opt`).length };
  }, kind);
  for (const kind of ['issuer', 'account', 'bill']) {
    await page.locator(`#dn4-${kind}`).click();
    const box = await seen(kind);
    assert.ok(box.options >= 2 && box.bottom <= box.floor + 1 && box.top >= 0, `${kind} ${JSON.stringify(box)}`);
    // Ô lên sát đầu vùng cuộn (kể cả ô dưới cùng): bàn phím iPhone che nửa dưới nên danh sách phải bắt đầu ở phần trên màn.
    assert.ok(Math.abs(box.lift) <= 2, `${kind} chưa lên đầu khung ${JSON.stringify(box)}`);
    assert.equal(await dialog.locator('.debit-body').isHidden(), true);
    assert.equal(await dialog.locator('.debit-excel').isHidden(), true);
    await page.locator('.dn4-month').focus();   // rời ô: đóng danh sách, trả lại xem trước và thanh nút
    assert.equal(await dialog.locator('.debit-excel').isVisible(), true);
  }
  await page.locator('#dn4-bill').click();
  await page.locator('#dn4-bill').fill('khach 7');
  await box(page, 'bill').locator('.dn4-opt', { hasText: 'Khach So 7' }).dispatchEvent('mousedown');
  assert.equal(await page.locator('#dn4-bill').inputValue(), 'Khach So 7');
  assert.equal(await page.evaluate(() => document.activeElement?.id ?? ''), '', 'chọn xong thì cất bàn phím');
  assert.equal(await dialog.locator('.debit-body').isVisible(), true);
  assert.equal(await dialog.locator('.debit-excel').innerText(), 'Gửi Excel');
  assert.equal(await dialog.locator('.dn4').evaluate(el => el.classList.contains('is-picking')), false);
  assert.match(await page.frameLocator('.debit-preview').locator('[data-blk="INFO"]').innerText(), /KHACH 7 CO\.,LTD/);
}, world => {
  priced(world);
  const many = Array.from({ length: 8 }, (_, i) => ({ ...COMPANY.customers[0], name: `Khach So ${i + 1}`, company: `KHACH ${i + 1} CO.,LTD`,
    header: { ...COMPANY.customers[0].header, name: `KHACH ${i + 1} CO.,LTD` } }));
  world.companyInfo = { ...COMPANY, customers: [...COMPANY.customers, ...many] };
}));

// DEBIT-NHIEU-THANG-01: tháng 8 còn nợ, tháng 9 đang mở; hai lần trả, một lần không rõ ngày; một dòng tháng 9 chưa ghi kho.
const twoMonths = world => {
  priced(world);
  world.trips.push({ ...world.trips[0], id: 998, month: '2026-08-01', container: 'TSTU1000030', event_date: '2026-08-05', origin: 'Kho C', unit_price_vnd: '60000000', amount_vnd: '60000000' });
  world.trips[0].origin = '';
  const paid = (id, date, amount, reference) => ({ id, pid: `PH-${id}`, date, method: 'THU TIỀN', amount_vnd: amount, reference, voided_by_event: null, void_reason: null, allocations: [] });
  world.receipts = [paid(1, '2026-08-20', '10000000', 'Chị Mẫu chuyển USD'), paid(2, '2026-09-30', '20000000', 'Không rõ ngày (ngày tượng trưng)')];
  world.monthValues = { '2026-08-01': { outstanding_vnd: '30000000' }, '2026-09-01': { outstanding_vnd: '183000000' } };
};
const HIDDEN = ['.dn4-origin', '.dn4-vat', '.dn4-status'];

test('Debit note nhiều tháng: chọn tháng bắt đầu thì hộp hiện từng tháng, từng lần trả, còn nợ; Excel và lời nhắn theo đúng số đó', async () => withPage(async ({ page }) => {
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog'), from = dialog.getByLabel('Gộp nhiều tháng');
  // Mở hộp luôn là một tháng, như cũ.
  assert.equal(await from.inputValue(), '');
  assert.deepEqual(await from.locator('option').allTextContents(), ['Chỉ tháng này', 'Gộp từ tháng 8/2026 · còn nợ từ đây']);
  assert.equal(await dialog.locator('.dn4-gop').count(), 0);
  await dialog.locator('[name="origin"]').selectOption({ label: 'Nơi C' });
  await from.selectOption('2026-08');
  for (const part of HIDDEN) assert.equal(await dialog.locator(part).isHidden(), true, part);
  assert.equal(await dialog.locator('.debit-body').isHidden(), true);
  const lines = locator => locator.locator('tr').evaluateAll(rows => rows.map(row => [...row.cells].map(cell => cell.innerText.trim()).join('|')));
  const tables = dialog.locator('.dn4-gop table');
  assert.deepEqual(await lines(tables.nth(0)), ['Month|Containers|Charges', 'Aug 2026|1|60.000.000', 'Sep 2026|3|183.000.000', 'Total|4|243.000.000']);
  // Ghi chú phiếu là ghi chú nội bộ: không tên người chuyển trên màn lẫn trong file.
  assert.deepEqual(await lines(tables.nth(1)), ['Date|Payments and deductions|Amount', '20/08/2026|Payment received · 收款 · USD 美金|10.000.000',
    'Không rõ ngày|Payment received · 收款|20.000.000', 'Total|30.000.000']);
  assert.match(await dialog.locator('.dn4-con-no').innerText(), /213\.000\.000/);
  assert.equal(await dialog.locator('.dn4-chuyen tr.is-month').count(), 2);
  assert.equal(await dialog.locator('.dn4-table').evaluate(pane => pane.scrollWidth - pane.clientWidth), 0);
  assert.equal(await dialog.locator('.dn4-foot strong').innerText(), '1 lần trả không rõ ngày');   // kho đã lọc trước đó không còn tác dụng, không nhắc
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.locator('.debit-excel').click()]);
  assert.equal(download.suggestedFilename(), 'Statement-Khach-Thu-Sua-Aug-Sep.xlsx');
  const xml = fs.readFileSync(await download.path()).toString('utf8');
  for (const text of ['TSTU1000030', 'MAUU5500008', '<v>213000000</v>', 'Payment received']) assert.ok(xml.includes(text), text);
  assert.doesNotMatch(xml, /Chị Mẫu|Chi Mau|tượng trưng/);
  assert.match(await dialog.locator('.dn4-msg').innerText(), /^Gửi anh\/chị bảng công nợ tháng 8 đến 9\/2026: 4 container, tổng 243\.000\.000 đ, đã trả 30\.000\.000 đ, còn nợ 213\.000\.000 đ\.\n您好，附上2026年8月至9月对账单/);
  // Quay về một tháng thì kho đã chọn và các ô cũ trở lại; đổi sang tháng cũ nhất thì không còn gì để gộp.
  await from.selectOption('');
  for (const part of HIDDEN) assert.equal(await dialog.locator(part).isVisible(), true, part);
  assert.equal(await tableOf(page).locator('tbody tr').count(), 2);
  await from.selectOption('2026-08');
  await dialog.locator('.dn4-month').selectOption('2026-08');
  assert.equal(await dialog.locator('.dn4-from').isHidden(), true);
  assert.equal(await dialog.locator('.dn4-gop').count(), 0);
}, twoMonths));

// Dòng điều chỉnh cả tháng cũng là một dòng của chứng từ (DEBIT-NOTE-06): từng bị đếm nhầm thành giá chưa ghi (máy đọc PR bắt được, 26/12/2026).
test('Debit note nhiều tháng: giá lạ chờ ở ô của tháng nào thì chỉ nhắc khi file có tháng đó; dòng điều chỉnh cả tháng không phải giá chưa ghi', async () => withPage(async ({ page }) => {
  const typeOdd = async (id, value) => { await page.locator(`tr[data-row="trip-${id}"] > td.unit-price`).click(); await page.keyboard.type(value); await page.keyboard.press('Enter'); await page.locator(`tr[data-row="trip-${id}"] > td.price-held`).waitFor(); };
  const dialog = page.locator('.debit-dialog'), foot = dialog.locator('.dn4-foot strong');
  const openSeptember = async () => { await page.locator('#thang-2026-09 .debit-open').click(); await tableOf(page).waitFor(); };
  await page.locator('.month-chip[data-month="2026-08"]').click();
  await typeOdd(998, '600000');
  await page.locator('.month-chip[data-month="2026-09"]').click();
  await openSeptember();
  assert.equal(await tableOf(page).locator('tr.is-extra').count(), 2);
  assert.doesNotMatch(await dialog.locator('.debit-status').innerText(), /giá chưa ghi/, 'giá chờ là của tháng 8');
  await page.keyboard.press('Escape');
  await typeOdd(11, '5000000');
  await openSeptember();
  assert.match(await foot.innerText(), /(^| )1 giá chưa ghi/);
  await dialog.getByLabel('Gộp nhiều tháng').selectOption('2026-08');
  assert.match(await foot.innerText(), /(^| )2 giá chưa ghi/);
  assert.equal(await dialog.locator('.debit-excel').isDisabled(), false);
}, world => {
  twoMonths(world);
  world.adjustments = [['2026-08-01', '300000'], ['2026-09-01', '500000'], ['2026-09-01', '-200000']].map(([month, amount], index) => ({ id: 71 + index, month, trip_id: null, legacy_row_id: null, amount_vnd: amount, note: null }));
}));

test('Debit note nhiều tháng: số không khớp sổ thì không tải được và nói lệch bao nhiêu', async () => withPage(async ({ page }) => {
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  await dialog.getByLabel('Gộp nhiều tháng').selectOption('2026-08');
  assert.equal(await dialog.locator('.debit-excel').isDisabled(), true);
  assert.match(await dialog.locator('.debit-checks').innerText(), /243,000,000|213,000,000/);
  await dialog.getByLabel('Gộp nhiều tháng').selectOption('');
  assert.equal(await dialog.locator('.debit-excel').isDisabled(), false);
}, world => { twoMonths(world); world.monthValues['2026-09-01'].end_of_month_vnd = '212000000'; }));

test('Debit note nhiều tháng trên điện thoại: thấy còn nợ, từng tháng, từng lần trả thay chỗ tờ in; nút vẫn là Gửi Excel', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  await page.frameLocator('.debit-preview').locator('[data-page]').first().waitFor();
  await dialog.getByLabel('Gộp nhiều tháng').selectOption('2026-08');
  assert.equal(await dialog.locator('.debit-body').isHidden(), true);
  assert.match(await dialog.locator('.dn4-con-no').innerText(), /213\.000\.000/);
  assert.equal(await dialog.locator('.dn4-chuyen').isHidden(), true);
  assert.match(await dialog.locator('.debit-status').innerText(), /^4 container · còn nợ 213\.000\.000 đ/);
  assert.equal(await dialog.locator('.debit-excel').innerText(), 'Gửi Excel');
  assert.equal(await page.evaluate(() => document.querySelector('.dn4').scrollWidth <= innerWidth), true);
  await dialog.getByLabel('Gộp nhiều tháng').selectOption('');
  assert.equal(await dialog.locator('.debit-body').isVisible(), true);
}, twoMonths));

// Sổ thật 25/12/2026: ghi chú điều chỉnh cả tháng dài tới 140 chữ kéo bảng rộng hơn hộp gần 400px.
test('Debit note: dòng điều chỉnh cả tháng có ghi chú dài thì xuống dòng, bảng không tràn ngang', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1265, height: 560 });
  await page.locator('#thang-2026-09 .debit-open').click();
  await tableOf(page).waitFor();
  assert.equal(await tableOf(page).locator('tr.is-extra').count(), 1);
  assert.equal(await page.locator('.dn4-table').evaluate(pane => pane.scrollWidth - pane.clientWidth), 0);
}, world => {
  priced(world);
  world.adjustments = [{ id: 71, month: '2026-09-01', trip_id: null, legacy_row_id: null, amount_vnd: '500000', note: 'Phi luu bai tinh them cho nhieu container cua ca thang, khach da dong y qua dien thoai '.repeat(2) }];
}));

test('Debit note nhiều tháng: Xem bản in là đúng tờ sẽ gửi, PDF chia trang không mất dòng nào', async () => withPage(async ({ page, world }) => {
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog'), view = page.frameLocator('.debit-preview');
  await openSheet(page);   // đang xem bản in một tháng mà gộp thì vẫn ở bản in, đổi sang tờ nhiều tháng
  await dialog.getByLabel('Gộp nhiều tháng').selectOption('2026-08');
  assert.equal(await view.locator('[data-title]').textContent(), 'STATEMENT-KHACH THU SUA-AUG-SEP');
  assert.match(await view.locator('[data-out]').innerText(), /Outstanding balance 未结余额\s+213,000,000/);
  assert.match(await view.locator('[data-blk="INFO"]').innerText(), /Aug – Sep 2026[\s\S]*VND/);
  assert.deepEqual([await view.locator('[data-month]').count(), await view.locator('[data-pay]').count(), await view.locator('[data-band]').count(), await view.locator('[data-row]').count()], [2, 42, 2, 4]);
  assert.doesNotMatch(await view.locator('body').innerText(), /Chi Mau|Chị Mẫu|tượng trưng/);
  await page.evaluate(() => {
    const original = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get;
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { get() { const win = original.call(this); win.print = () => {}; win.focus = () => {}; return win; } });
  });
  await dialog.locator('.debit-print').click();
  await settled(page);
  const printed = page.frameLocator('.debit-print-frame'), sheets = printed.locator('[data-page]');
  await sheets.first().waitFor({ state: 'attached' });
  assert.equal(await page.locator('.debit-print-frame').evaluate(frame => frame.contentDocument.title), 'Statement-Khach-Thu-Sua-Aug-Sep');
  // 42 lần trả dài hơn một trang: phần tổng sang trang, không trang nào tràn khổ giấy.
  assert.ok(await sheets.count() >= 2);
  assert.deepEqual(await sheets.evaluateAll(list => list.filter(sheet => sheet.scrollHeight > sheet.clientHeight + 1).length), 0);
  assert.deepEqual([await printed.locator('[data-pay]').count(), await printed.locator('[data-out]').count(), await printed.locator('[data-row]').count(), await printed.locator('[data-total]').count()], [42, 1, 4, 1]);
  await dialog.locator('.dn4-look').click();
  assert.equal(await dialog.locator('.dn4-gop').isVisible(), true);
  assert.equal(world.requests.length, 0);
}, world => {
  twoMonths(world);
  for (let n = 0; n < 40; n++) world.receipts.push({ ...world.receipts[0], id: 100 + n, pid: `PH-${100 + n}`, date: '2026-09-10', amount_vnd: '0' });
}));
