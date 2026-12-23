/* Trình duyệt (Playwright) cho hộp Debit note mẫu v4 (DEBIT-NOTE-03, specs/v7-debit-note.md Mẫu v4 → Luồng): màn rộng chọn thẳng trên
 * tờ debit (DEBIT-TREN-TO-01), điện thoại theo luồng D; mẫu chọn theo cấu hình máy chủ (?debit= để xem thử), ba ô gõ tìm tên từ Thông tin cty, bảng có gì xuất nấy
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
// Màn rộng: bấm ô ở đầu hộp thì ô gõ tìm mở ngay tại đó, danh sách thả sẵn.
const openPick = (page, kind) => page.locator(`.dn4-box[data-kind="${kind}"]`).click();
// Chọn một dòng như người dùng: bấm vào ô, gõ, nhấn chuột vào dòng (chọn lúc nhấn, trước khi ô mất chọn).
async function pick(page, kind, typed, text) {
  await openPick(page, kind);
  await page.locator(`#dn4-${kind}`).fill(typed);
  await box(page, kind).locator('.dn4-opt', { hasText: text }).first().dispatchEvent('mousedown');
}

test('Debit note v4: bảng có gì xuất nấy — chuyến chưa có giá không chặn, in trống; không ô xác nhận; Tải Excel xong hiện tên file và lời nhắn', async () => withPage(async ({ page, world }) => {
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  const view = page.frameLocator('.debit-preview');
  await view.locator('[data-page]').first().waitFor();
  assert.deepEqual(world.debitConfigReads, ['']);
  assert.equal(await dialog.locator('.debit-checks').isHidden(), true);
  assert.equal(await dialog.locator('.debit-ack, [name="number"], [name="issueDate"], [name="customer.legal"]').count(), 0);
  assert.equal(await dialog.locator('.debit-excel').isDisabled(), false);
  assert.equal(await dialog.locator('.debit-excel').innerText(), 'Tải Excel');
  assert.equal(await dialog.locator('.debit-print').innerText(), 'PDF');
  assert.equal(await dialog.locator('.debit-status').innerText(), '3 container · 143.000.000 đ · 1 chuyến chưa có giá');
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
  await page.keyboard.press('Escape');   // Esc lần đầu đóng lời nhắn, lần sau đóng hộp
  assert.equal(await dialog.locator('.dn4-done').isHidden(), true);
  assert.equal(await dialog.isVisible(), true);
  await page.keyboard.press('Escape');
  assert.equal(await dialog.isHidden(), true);
  await settled(page);
  assert.deepEqual(world.requests, []);   // chỉ đọc
}, world => { world.debitConfig = config; }));

test('Debit note v4: đủ giá; In PDF dựng trang A4 ngang; ACCOUNT STATUS tùy chọn và nhớ theo sổ; không in tiếng Việt; ?debit=v3 về mẫu cũ', async () => withPage(async ({ page }) => {
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  const view = page.frameLocator('.debit-preview');
  await view.locator('[data-page]').first().waitFor();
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
  assert.equal(await page.evaluate(() => window.__printed), 1);
  const printed = await page.evaluate(() => { const target = document.querySelector('.debit-print-frame').contentDocument;
    return { pages: target.querySelectorAll('[data-page]').length, kind: target.querySelector('[data-page]').dataset.page, title: target.title,
      rows: target.querySelectorAll('[data-row]').length, page: [...target.styleSheets[0].cssRules].find(rule => rule.cssText.startsWith('@page')).cssText,
      inflate: target.querySelector('style').textContent.includes('html{-webkit-text-size-adjust:100%;text-size-adjust:100%}') }; });
  assert.deepEqual(printed, { pages: 1, kind: 'single', title: 'Debit-Khach-Thu-Sua-Sep', rows: 3, page: '@page { size: a4 landscape; margin: 0px; }', inflate: true });
  await dialog.locator('.debit-close').click();
  await page.locator('#thang-2026-09 .debit-open').click();
  assert.equal(await dialog.locator('[name="accountStatus"]').isChecked(), true);   // nhớ theo sổ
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
  await page.frameLocator('.debit-preview').locator('[data-page]').first().waitFor();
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
  await view.locator('[data-page]').first().waitFor();
  assert.deepEqual(world.companyInfoReads, ['']);
  assert.equal(await page.locator('#dn4-issuer').inputValue(), 'DEMO LOGISTICS CO.,LTD');   // chưa chọn: theo cấu hình
  assert.equal(await page.locator('#dn4-account').inputValue(), 'Chưa chọn');
  assert.equal(await box(page, 'account').locator('.dn4-note').innerText(), 'Chứng từ in [Account no.]');
  assert.match(await view.locator('[data-blk="LH"]').innerText(), /^DEMO LOGISTICS CO.,LTD[\s\S]*1 Demo Street/);

  // Nhận tiền vào: bấm vào thả cả danh sách, dòng chính là tên chủ tài khoản; gõ thì lọc, khớp tên lên trước.
  await openPick(page, 'account');
  assert.deepEqual(await options(page, 'account'), ['Chưa chọn', 'CONG TY GIA', 'TEST CO']);
  assert.deepEqual(await box(page, 'account').locator('.dn4-opt span').allInnerTexts(), ['Chứng từ in [Account no.]', 'TEST BANK · VND · …7890', 'BANK B · USD · …0123']);
  await page.locator('#dn4-account').fill('test');
  assert.deepEqual(await options(page, 'account'), ['TEST CO', 'CONG TY GIA']);
  await page.keyboard.press('Escape');   // đóng danh sách, không đóng hộp
  assert.equal(await dialog.isVisible(), true);
  assert.equal(await box(page, 'account').locator('.dn4-list').isHidden(), true);
  assert.equal(await page.locator('#dn4-account').inputValue(), 'Chưa chọn');
  await page.keyboard.press('Enter');   // tiêu điểm về ô ở đầu hộp, Enter mở lại
  await page.locator('#dn4-account').fill('test');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#dn4-account').inputValue(), 'TEST CO');
  assert.equal(await box(page, 'account').locator('.dn4-note').innerText(), 'BANK B · USD · STK 000123 · SWIFT TESTVNVX');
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
  assert.equal(await box(page, 'account').locator('.dn4-note').innerText(),
    'Cong Ty Phat Hanh chưa có tài khoản ở cột ngân hàng trên Sheet. Chứng từ in [Account no.]');
  await pick(page, 'account', 'gia', 'CONG TY GIA');
  await openPick(page, 'bill');
  await page.locator('#dn4-bill').fill('khong co');
  assert.equal(await box(page, 'bill').locator('.dn4-empty').innerText(), 'Không có tên này trong Thông tin cty.');
  await page.keyboard.press('Escape');
  await pick(page, 'bill', 'cong ty', 'Cong Ty Phat Hanh');
  assert.match(await view.locator('[data-blk="INFO"]').innerText(), /PHAT HANH CO.,LTD, 9 Duong Gia, Phuong Gia, Tax ID 0000000009/);
  assert.equal(await box(page, 'bill').locator('.dn4-note').innerText(), 'PHAT HANH CO.,LTD, 9 Đường Giả, Phường Giả, Tax ID 0000000009');
  await dialog.locator('.debit-close').click();

  await page.locator('#thang-2026-09 .debit-open').click();
  await view.locator('[data-page]').first().waitFor();
  assert.deepEqual(await Promise.all(['issuer', 'account', 'bill'].map(kind => page.locator(`#dn4-${kind}`).inputValue())),
    ['Cong Ty Phat Hanh', 'CONG TY GIA', 'Cong Ty Phat Hanh']);   // nhớ theo sổ
  await dialog.locator('.debit-close').click();

  // Tài khoản đã nhớ mà Sheet bỏ đi thì coi như chưa chọn.
  world.companyInfo = { ...COMPANY, accounts: COMPANY.accounts.slice(1) };
  await page.locator('#thang-2026-09 .debit-open').click();
  await view.locator('[data-page]').first().waitFor();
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
  await view.locator('[data-page]').first().waitFor();
  await pick(page, 'issuer', 'mini', 'MINI');
  assert.equal(await page.locator('#dn4-account').inputValue(), 'MINI COMPANY LIMITED');   // USD đầu tiên, bỏ qua CNY đứng trước
  assert.equal(await box(page, 'account').locator('.dn4-note').innerText(), 'NH GIA USD · USD · STK 8000 008 · SWIFT GIAUVNVX');
  const bottom = await view.locator('[data-blk="BOTTOM"]').innerText();
  assert.match(bottom, /Beneficiary 收款人\s+MINI COMPANY LIMITED/);
  assert.match(bottom, /USD Account 美元账号\s+8000 008/);
  assert.match(await view.locator('[data-blk="LH"]').innerText(), /^MINI COMPANY LIMITED/);

  await openPick(page, 'account');
  assert.deepEqual(await options(page, 'account'), ['Chưa chọn', 'MINI CO', 'MINI COMPANY LIMITED', 'MINI CO', 'CONG TY GIA']);   // TEST CO trùng số …123 nên ẩn
  assert.deepEqual((await box(page, 'account').locator('.dn4-opt span').allInnerTexts()).slice(1, 3),
    ['NH GIA CNY · CNY · …0007 · của MINI', 'NH GIA USD · USD · …0008 · của MINI']);   // đuôi theo chữ số, bỏ dấu cách
  await page.keyboard.press('Escape');
  await pick(page, 'account', 'cny', 'NH GIA CNY');   // vẫn đổi được
  assert.match(await view.locator('[data-blk="BOTTOM"]').innerText(), /CNY Account 人民币账号\s+7000007/);
  await dialog.locator('.debit-close').click();

  await page.locator('#thang-2026-09 .debit-open').click();
  await view.locator('[data-page]').first().waitFor();
  assert.deepEqual(await Promise.all(['issuer', 'account'].map(kind => page.locator(`#dn4-${kind}`).inputValue())), ['MINI', 'MINI CO']);   // nhớ theo sổ

  // Về công ty theo cấu hình: tài khoản về theo cấu hình.
  await openPick(page, 'issuer');
  await box(page, 'issuer').locator('.dn4-opt').first().dispatchEvent('mousedown');
  assert.equal(await page.locator('#dn4-account').inputValue(), 'Chưa chọn');
  assert.equal(await box(page, 'account').locator('.dn4-note').innerText(), 'Chứng từ in [Account no.]');
}, world => { priced(world); world.companyInfo = WITH_OWN; }));

test('Debit note v4: chưa bật Thông tin cty thì nêu lý do, ô chỉ còn lựa chọn theo cấu hình; vẫn xuất được', async () => withPage(async ({ page }) => {
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  await page.frameLocator('.debit-preview').locator('[data-page]').first().waitFor();
  assert.equal(await dialog.locator('.dn4-warn').innerText(), 'Máy chủ chưa đọc Sheet thông tin khách hàng.');
  await openPick(page, 'account');
  assert.deepEqual(await options(page, 'account'), ['Chưa chọn']);
  assert.equal(await dialog.locator('.debit-excel').isDisabled(), false);
}, priced));

test('Debit note v4: đổi tháng ngay trong hộp (các tháng có nút Debit note trên sổ)', async () => withPage(async ({ page }) => {
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  const view = page.frameLocator('.debit-preview');
  await view.locator('[data-page]').first().waitFor();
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

// DEBIT-TREN-TO-01 (người dùng 23/12/2026: "nếu mà có nhiều chuyến … ng dùng phải di chuyển nhiều nơi để chọn nữa"): mọi lựa chọn nằm một hàng ở đầu hộp.
const LONG_BOOK = world => {
  priced(world);
  world.companyInfo = WITH_OWN;
  const base = world.trips[0];
  world.trips.push(...Array.from({ length: 24 }, (_, i) => ({ ...base, id: 200 + i, container: `TSTU3${String(100000 + i)}`, event_date: '2026-09-16', origin: i % 2 ? 'Kho A' : 'Kho B' })));
};
const BAR = ['.dn4-when', '.dn4-origin', '.dn4-box[data-kind="issuer"]', '.dn4-box[data-kind="account"]', '.dn4-box[data-kind="bill"]', '.dn4-vat', '.dn4-status'];
const chosenText = (page, kind) => page.locator(`.dn4-box[data-kind="${kind}"] b`).innerText();
// Chữ bấm được trên tờ; bấm thẳng vào đó cũng mở ô chọn của nó.
const cell = (page, kind) => page.frameLocator('.debit-preview').locator(`[data-pick="${kind}"]`);
const sheetAt = (page, top) => page.evaluate(to => { const el = document.querySelector('.debit-preview').contentDocument.documentElement; if (to !== undefined) el.scrollTop = to; return el.scrollTop; }, top);

test('Debit note màn rộng: bảy lựa chọn một hàng ở đầu hộp, cuộn tờ không trôi; ô gõ mở ngay chỗ bấm, trọn trong màn; bấm chữ trên tờ cũng được; không lọt vào bản in', async () => withPage(async ({ page, world }) => {
  for (const size of [{ width: 1280, height: 560 }, { width: 1920, height: 950 }, { width: 800, height: 600 }]) {
    await page.setViewportSize(size);
    await page.evaluate(() => localStorage.clear());
    await page.locator('#thang-2026-09 .debit-open').click();
    const dialog = page.locator('.debit-dialog'), view = page.frameLocator('.debit-preview');
    await view.locator('[data-page]').first().waitFor();
    const where = JSON.stringify(size);
    // Ô nào cũng thấy trọn, bấm được, theo đúng thứ tự; từ 1101px là một hàng. Cuộn tờ tới cuối thì cả hàng đứng nguyên.
    const bar = () => page.evaluate(names => names.map(name => {
      const item = document.querySelector(name), at = item.getBoundingClientRect(), top = document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2);
      return { left: Math.round(at.left), right: Math.round(at.right), top: Math.round(at.top), bottom: Math.round(at.bottom), hit: item.contains(top) };
    }), BAR);
    const start = await bar();
    assert.ok(start.every(item => item.hit && item.left >= 0 && item.right <= size.width && item.bottom - item.top === 44), `${where} ${JSON.stringify(start)}`);
    assert.ok(start.every((item, i) => !i || item.top > start[i - 1].top || (item.top === start[i - 1].top && item.left >= start[i - 1].right + 8)), `${where} ${JSON.stringify(start)}`);
    assert.equal(new Set(start.map(item => item.top)).size, size.width > 1100 ? 1 : 2, where);
    assert.ok(await sheetAt(page, 9999) > 0 || size.height === 950, where);
    assert.deepEqual(await bar(), start, where);
    await sheetAt(page, 0);
    // Ô chưa chọn tô vàng và nói phải làm gì; trên tờ chỗ còn in [Tên trường] cũng nền vàng.
    assert.deepEqual(await dialog.locator('.dn4-box').evaluateAll(items => items.map(item => [item.dataset.kind, item.classList.contains('is-empty'), item.querySelector('b').textContent])),
      [['issuer', false, 'DEMO LOGISTICS CO.,LTD'], ['account', true, 'Chọn tài khoản'], ['bill', true, 'Chọn khách']]);
    assert.deepEqual(await Promise.all(['issuer', 'bill', 'account'].map(async kind => [await cell(page, kind).count(), await view.locator(`[data-pick="${kind}"][data-empty]`).count()])), [[1, 0], [1, 1], [4, 4]]);
    assert.equal(await cell(page, 'bill').innerText(), '[Customer legal name & address]');
    // Không thừa chỗ: tờ và bảng trải hết bề ngang, PAYMENT ngay dưới dòng tổng, cả danh sách là một tờ liền.
    await sheetAt(page, 9999);
    const sheet = await page.evaluate(() => {
      const target = document.querySelector('.debit-preview').contentDocument, at = name => target.querySelector(name).getBoundingClientRect(), zoom = Number(target.querySelector('.debit-root').style.zoom);
      const pane = target.documentElement.clientWidth;
      return { pages: target.querySelectorAll('[data-page]').length, side: Math.round(pane - at('[data-page]').width), table: Math.round(pane - at('[data-row]').width - 80 * zoom), gap: Math.round((at('[data-blk="BOTTOM"]').top - at('[data-total]').bottom) / zoom) };
    });
    assert.deepEqual([sheet.pages, Math.abs(sheet.side) <= 1, Math.abs(sheet.table) <= 1, sheet.gap <= 32], [1, true, true, true], `${where} ${JSON.stringify(sheet)}`);
    await sheetAt(page, 0);
    // Ô gõ mở đè đúng chỗ vừa bấm, danh sách trọn trong màn; Esc đóng danh sách, hộp vẫn mở, tiêu điểm ở ô của nó trong hàng.
    for (const [from, open] of [['đầu hộp', kind => openPick(page, kind)], ['trên tờ', kind => cell(page, kind).first().click()]]) for (const kind of ['issuer', 'account', 'bill']) {
      await open(kind);
      const fit = await page.evaluate(([k, onSheet]) => {
        const at = item => item.getBoundingClientRect(), card = at(document.querySelector(`.dn4-pick[data-kind="${k}"] .dn4-card`)), input = at(document.querySelector(`#dn4-${k}`)), panel = at(document.querySelector('.debit-panel'));
        const frame = document.querySelector('.debit-preview'), off = onSheet ? at(frame) : { left: 0, top: 0 };
        const spot = at(onSheet ? frame.contentDocument.querySelector(`[data-pick="${k}"]`) : document.querySelector(`.dn4-box[data-kind="${k}"]`)), left = spot.left + off.left - (onSheet ? 11 : 0), top = spot.top + off.top;
        return { inside: card.top >= 0 && card.bottom <= innerHeight && card.left >= 0 && card.right <= innerWidth, focus: document.activeElement.id,
          atSpot: Math.abs(card.left - Math.min(left, panel.right - card.width)) <= 2 && input.top <= top + 1 && input.bottom >= top + 16 };
      }, [kind, from === 'trên tờ']);
      assert.deepEqual(fit, { inside: true, focus: `dn4-${kind}`, atSpot: true }, `${where} ${from} ${kind}`);
      await page.keyboard.press('Escape');
      assert.equal(await box(page, kind).locator('.dn4-card').isHidden(), true);
      assert.deepEqual(await page.evaluate(() => [document.activeElement.className, document.activeElement.dataset.kind]), [(await page.locator(`.dn4-box[data-kind="${kind}"]`).getAttribute('class')), kind]);
    }
    await pick(page, 'issuer', 'mini', 'MINI');
    assert.equal(await cell(page, 'issuer').innerText(), 'MINI COMPANY LIMITED', where);
    assert.deepEqual([await chosenText(page, 'account'), await cell(page, 'account').nth(2).innerText()], ['USD …0008 · MINI COMPANY LIMITED', '8000 008'], where);
    await dialog.locator('[name="vat"]').selectOption('row');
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
  assert.equal(await page.evaluate(() => document.querySelector('.debit-print-frame').contentDocument.querySelectorAll('button, select, input, [class*="dn4"], [data-pick]').length), 0);
  // Tờ liền chỉ có trên màn: bản in vẫn chia trang A4, trang nào cũng có số trang.
  assert.deepEqual(await page.evaluate(() => [...document.querySelector('.debit-print-frame').contentDocument.querySelectorAll('[data-page]')].map(item => [item.style.width, item.style.height, /Page \d of 2/.test(item.textContent)])),
    [['297mm', '210mm', true], ['297mm', '210mm', true]]);
  await settled(page);
  assert.deepEqual(world.requests, []);
}, LONG_BOOK));

// Người dùng 23/12/2026: "ko nên để full screen vậy, nên thu về giữa màn hình". Tháng 9 có 3 dòng, tháng 8 có 24 (cao hết mức cho phép).
const place = page => page.evaluate(names => {
  const at = name => document.querySelector(name).getBoundingClientRect(), panel = at('.debit-panel'), frame = document.querySelector('.debit-preview');
  return { top: panel.top, below: innerHeight - panel.bottom, left: panel.left, right: innerWidth - panel.right, width: panel.width, height: panel.height,
    empty: Math.round(panel.bottom - frame.contentDocument.querySelector('[data-page]').getBoundingClientRect().bottom - frame.getBoundingClientRect().top),
    boxes: names.map(name => at(name).left), title: at('.dn4-head h2').left, sheet: frame.getBoundingClientRect().left + frame.contentDocument.querySelector('[data-pick="issuer"]').getBoundingClientRect().left };
}, BAR);
const near = (a, b, off = 1.5) => Math.abs(a - b) <= off;
test('Debit note là hộp giữa màn, cao vừa tờ; tháng nhiều chuyến cao tới lề cho phép; lọc kho thì đầu hộp đứng yên', async () => withPage(async ({ page }) => {
  const dialog = page.locator('.debit-dialog');
  for (const [size, margin] of [[{ width: 1919, height: 868 }, 24], [{ width: 1280, height: 560 }, 12]]) {
    await page.setViewportSize(size);
    await page.locator('#thang-2026-09 .debit-open').click();
    await page.frameLocator('.debit-preview').locator('[data-page]').first().waitFor();
    const say = (...values) => JSON.stringify([size, ...values]);
    // Tháng ít chuyến: giữa màn cả hai chiều, không thừa chỗ dưới tờ, tên hộp thẳng lề trái của tờ.
    const small = await place(page);
    assert.ok(near(small.left, small.right) && near(small.top, small.below) && small.width === Math.min(1400, size.width - 24), say(small));
    assert.ok(small.top >= margin && small.empty <= 1 && near(small.title, small.sheet) && near(small.boxes[0], small.sheet), say(small));
    if (size.width > 1600) assert.ok(small.top > 60, say(small));
    // Sang tháng nhiều chuyến: hộp cao tới lề cho phép, không tràn màn.
    await dialog.locator('.dn4-month').selectOption('2026-08');
    const large = await place(page);
    assert.ok(near(large.top, margin) && near(large.below, margin), say(large));
    // Lọc một kho: tờ ngắn lại, mép trên và hàng ô ở đầu hộp không chạy khỏi con trỏ.
    await dialog.locator('[name="origin"]').selectOption({ label: 'Kho B' });
    const one = await place(page);
    assert.ok(near(one.top, large.top) && one.empty <= 1 && (size.width < 1600 || one.height < large.height), say(large, one));
    assert.ok(one.boxes.every((left, i) => near(left, large.boxes[i], 6)), say(large, one));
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

// Người dùng gửi ảnh 23/12/2026: viền xanh của ô đang chọn đè mất chữ "Kho".
test('Debit note màn rộng: viền tiêu điểm ôm cả ô nên không đè nhãn, Tab đi hết hàng theo thứ tự; bấm ra nền chỉ đóng hộp khi không phải để đóng danh sách hay đang bôi đen chữ', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1919, height: 868 });
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  await page.frameLocator('.debit-preview').locator('[data-page]').first().waitFor();
  await dialog.locator('.dn4-month').focus();
  for (const [i, name] of BAR.entries()) {
    if (i) await page.keyboard.press('Tab');
    assert.deepEqual(await page.evaluate(at => { const item = document.activeElement, whole = document.querySelector(at), label = whole.querySelector('span').getBoundingClientRect(), ring = item.getBoundingClientRect(), css = getComputedStyle(item);
      return [whole.contains(item), css.outlineStyle, item.type === 'checkbox' || (ring.left <= label.left && ring.top <= label.top && ring.right >= label.right && ring.bottom >= label.bottom)]; }, name), [true, 'solid', true], name);
  }
  // Tab trong ô gõ: đóng danh sách, sang ô kế trong hàng.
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

test('Debit note màn rộng, tháng nhiều chuyến: cuộn tờ thì tên cột và dòng tổng đứng yên như Freeze Panes, đổi lựa chọn giữa chừng vẫn đứng ở dòng đang xem', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  await page.locator('#thang-2026-09 .debit-open').click();
  await page.frameLocator('.debit-preview').locator('[data-page]').first().waitFor();
  // Mép trên hàng tên cột, mép dưới dòng tổng, mép dưới khối PAYMENT so với khung tờ; dòng chuyến không hiện xuyên qua hai hàng đứng yên.
  const look = () => page.evaluate(() => {
    const target = document.querySelector('.debit-preview').contentDocument, tall = target.documentElement.clientHeight, at = name => target.querySelector(name).getBoundingClientRect();
    const solid = name => { const box = at(name), hit = target.elementFromPoint(box.left + 30, box.top + box.height / 2); return target.querySelector(name).contains(hit) && getComputedStyle(target.querySelector(name)).backgroundColor !== 'rgba(0, 0, 0, 0)'; };
    return { head: Math.round(at('[data-reftop]').top), total: Math.round(tall - at('[data-total]').bottom), pay: Math.round(tall - at('[data-blk="BOTTOM"]').bottom), solid: solid('[data-reftop]') && solid('[data-total]') };
  });
  const top = await look();
  assert.ok(top.head > 100 && top.total === 0 && top.pay < 0 && top.solid, JSON.stringify(top));
  assert.equal(await page.evaluate(() => document.activeElement.className.includes('debit-excel')), true);
  await page.keyboard.press('PageDown');   // tiêu điểm đang ở nút Tải Excel, không cần bấm vào tờ trước
  const middle = await look(), row = await sheetAt(page);
  assert.ok(row > 100 && middle.head === 0 && middle.total === 0 && middle.solid, JSON.stringify([row, middle]));
  await pick(page, 'issuer', 'mini', 'MINI');
  assert.equal(await chosenText(page, 'account'), 'USD …0008 · MINI COMPANY LIMITED');   // tài khoản đọc được ở đầu hộp dù PAYMENT còn nằm dưới màn
  assert.ok(Math.abs(await sheetAt(page) - row) <= 1);
  for (let i = 0; i < 6; i++) await page.keyboard.press('PageDown');
  const end = await look();
  assert.ok(end.pay >= 0 && end.total > 100 && end.solid, JSON.stringify(end));
  // Mở danh sách từ chữ trên tờ rồi cuộn: chữ trôi đi thì danh sách đóng, không nằm lại lơ lửng.
  await cell(page, 'account').first().click();
  assert.equal(await box(page, 'account').locator('.dn4-card').isVisible(), true);
  await sheetAt(page, 0);
  await page.waitForFunction(() => !document.querySelector('.dn4-pick.is-open'));
  // Đổi tháng: tờ khác nên về đầu tờ, con trỏ bàn phím vẫn ở ô Tháng.
  await sheetAt(page, 200);
  await page.locator('.dn4-month').focus();
  await page.locator('.dn4-month').selectOption('2026-08');
  assert.deepEqual([await sheetAt(page), await page.evaluate(() => document.activeElement.className)], [0, 'dn4-month']);
  await page.locator('.dn4-month').selectOption('2026-09');
  // Thu còn cỡ điện thoại rồi mở rộng lại: lựa chọn giữ nguyên, các ô về đúng bố cục của cỡ màn.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => !document.querySelector('.dn4.is-paper'));
  assert.equal(await page.locator('#dn4-account').isVisible(), true);
  assert.equal(await page.locator('#dn4-account').inputValue(), 'MINI COMPANY LIMITED');
  await page.setViewportSize({ width: 1280, height: 560 });
  await page.waitForFunction(() => document.querySelector('.dn4.is-paper'));
  assert.equal(await page.locator('#dn4-account').isHidden(), true);
  assert.equal(await chosenText(page, 'issuer'), 'MINI');
  await page.locator('.debit-body').hover();
  await page.mouse.click(640, 400);   // bấm vào tờ (tiêu điểm vào khung xem trước) rồi Esc vẫn đóng hộp
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('.debit-dialog').hidden);
}, world => {
  LONG_BOOK(world);
  world.trips.push({ ...world.trips[0], id: 998, month: '2026-08-01', container: 'TSTU2000006', event_date: '2026-08-02' });
}));

// VAT-SO-03: mức VAT theo tháng. Đầu hộp và tờ phải cùng ghi mức của tháng đang xuất, kể cả vừa đổi sang tháng mức khác.
test('Debit note trên tờ: tháng mức 10% thì đầu hộp và tờ đều ghi 10%, đổi tháng thì ô VAT vẽ lại theo tháng đó; cả hàng vẫn trọn', async () => withPage(async ({ page }) => {
  const dialog = page.locator('.debit-dialog'), view = page.frameLocator('.debit-preview');
  const rates = async () => [(await dialog.locator('header .dn4-vat').innerText()).match(/\d+%/g), (await view.locator('[data-reftop]').innerText()).match(/VAT \d+%/g)];
  for (const size of [{ width: 1265, height: 560 }, { width: 1920, height: 910 }]) {
    await page.setViewportSize(size);
    await page.locator('#thang-2026-09 .debit-open').click();
    await view.locator('[data-page]').first().waitFor();
    assert.deepEqual(await rates(), [['10%'], ['VAT 10%']], JSON.stringify(size));
    assert.equal(await dialog.locator('header .dn4-vat').innerText().then(text => text.replace(/\s+/g, ' ').trim()), 'VAT 10% theo sổ');
    assert.equal(await dialog.locator('header [name="vat"]').getAttribute('title'), 'Theo sổ: 10% trên các khoản đã chọn. Đổi bằng nút VAT trên thanh bảng chuyến');
    const bar = await dialog.locator('header').evaluate(el => ({ fits: el.scrollWidth <= el.clientWidth && [...el.querySelectorAll('.dn4-vat select')].every(item => item.scrollWidth <= item.clientWidth), height: el.offsetHeight, rows: new Set([...el.querySelector('.dn4-bar').children].map(item => Math.round(item.getBoundingClientRect().top))).size }));
    assert.ok(bar.fits && bar.height < 112 && bar.rows === 1, `${JSON.stringify(size)} ${JSON.stringify(bar)}`);
    await dialog.locator('.dn4-month').selectOption('2026-08');
    assert.deepEqual(await rates(), [['8%'], ['VAT 8%']], JSON.stringify(size));
    assert.match(await dialog.locator('header [name="vat"]').getAttribute('title'), /^Theo sổ: 8% trên đơn giá/);
    // Tháng sổ không tính VAT: ô mở khóa về "Không", tờ không có cột VAT; quay lại tháng có VAT thì khóa lại.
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
test('Debit note trên tờ: tự chọn 10% ở đầu hộp thì cột trên tờ ghi 10%, không còn chữ 8% nào', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog'), view = page.frameLocator('.debit-preview');
  await view.locator('[data-page]').first().waitFor();
  assert.equal(await dialog.locator('header .dn4-vat > span').innerText(), 'VAT');   // mức nằm ở lựa chọn, không ghi cứng ở nhãn
  await dialog.locator('header [name="vat"]').selectOption({ label: '10% trên cả dòng (giá + phí)' });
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
  assert.deepEqual(await page.evaluate(() => window.__shared), [[['Debit-Khach-Thu-Sua-Sep.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', true]]]);
  assert.match(await dialog.locator('.dn4-done').innerText(), /Đã mở khung gửi file/);
  await dialog.locator('.dn4-back').click();
  // Màn rộng: hộp giữa màn, tờ đọc được ở cỡ thật trở lên, nút về Tải Excel ở đầu hộp.
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForFunction(() => document.querySelector('.debit-excel').textContent === 'Tải Excel');
  const [panel, load] = [await at('.debit-panel'), await at('.debit-excel')];
  assert.ok(panel.x === 12 && panel.width === 1256 && Math.abs(panel.y * 2 + panel.height - 720) <= 2, JSON.stringify(panel));
  assert.ok(load.y - panel.y < 40);
  const wide = await fit();
  assert.ok(Number(wide.zoom) >= 1 && Number(wide.zoom) <= 1.5 && wide.fits, JSON.stringify(wide));
  // Màn 1920×1080 (Chrome còn 1920×910): thấy trọn cả tờ, khỏi cuộn, kể cả khi có dải báo 34px dưới đầu hộp.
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
