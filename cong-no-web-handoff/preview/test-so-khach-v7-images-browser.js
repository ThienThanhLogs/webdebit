/* Trình duyệt (Playwright) cho ảnh chứng từ phiếu thu (CHUNG-TU-01). Máy chủ giả, ảnh giả vẽ bằng canvas, không chạm DB. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { clock, now, todayMonth, withPage, viewMonth, settled } = require('./so-khach-v7-browser-world');

// SO-GON-04: ảnh dán vào khung "Ghi phiếu thu" (bên phải, ngoài sổ), không còn hàng nhập trong từng tháng.
const section = '.entry-drawer';
const today = `${clock.slice(8, 10)}/${clock.slice(5, 7)}/${clock.slice(0, 4)}`;

// Dán một ảnh giả (hoặc file không phải ảnh) như Ctrl+V vào phần tử đang chọn.
const paste = (page, { color = '#2a6', kind = 'image', width = 300, height = 600 } = {}) => page.evaluate(async ({ color, kind, width, height }) => {
  let file;
  if (kind === 'pdf') file = new File(['%PDF-1.7 fake'], 'bang-ke.pdf', { type: 'application/pdf' });
  else {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const draw = canvas.getContext('2d');
    draw.fillStyle = color; draw.fillRect(0, 0, width, height);
    draw.fillStyle = '#fff'; draw.font = '28px sans-serif'; draw.fillText('ẢNH GIẢ 50.000.000', 10, height / 2);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    file = new File([blob], 'anh-gia.png', { type: 'image/png' });
  }
  const data = new DataTransfer();
  data.items.add(file);
  (document.activeElement ?? document.body).dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}, { color, kind, width, height });

// Phiếu chưa có ảnh không vẽ kẹp giấy: đính ở hộp Sửa phiếu thu, mở từ ⋯ của phiếu (SUA-PHIEU-01).
async function addImages(page) {
  await page.locator('.pay-row .row-more').first().click();
  await page.locator('.cn-menu').getByRole('menuitem', { name: 'Chỉnh sửa' }).click();
  await page.locator('.edit-receipt').waitFor();
}

// Phiếu đã vào sổ mà ảnh chưa lưu được: băng kết quả là chỗ duy nhất báo lại, nên phải chỉ đúng lối thêm ảnh (phiếu chưa có ảnh không vẽ kẹp
// giấy) và ở lại tới khi bấm Đóng. Ghi trọn vẹn thì băng tự tắt.
for (const lost of [true, false]) test(lost ? 'ảnh chưa lưu được: băng kết quả chỉ lối thêm ảnh và không tự tắt' : 'ảnh lưu đủ: băng kết quả tự tắt sau 12 giây', async () => withPage(async ({ page, world }) => {
  const entry = page.locator(section), strip = page.locator('.saved-strip'), images = '**/api/v7/receipts/images';
  await page.clock.install({ time: now() });
  if (lost) await page.route(images, route => route.fulfill({ status: 422, contentType: 'application/json', body: '{"error":"IMAGE_INVALID","message":"Ảnh hỏng."}' }));
  await page.locator('.entry-open').click();
  await entry.locator('.receipt-amount').fill('50000000');
  await paste(page);
  await page.waitForSelector(`${section} .image-thumb`);
  await entry.locator('.entry-today').click();
  await entry.locator('.entry-next').click();
  await entry.locator('.receipt-save').click();
  await strip.waitFor();
  assert.match(await strip.innerText(), lost ? /Phiếu đã ghi đúng số tiền, nhưng còn 1 ảnh chưa lưu: bấm ⋯ của phiếu PH-001, chọn Chỉnh sửa rồi dán lại ảnh\./ : /Kèm 1 ảnh\./);
  await settled(page);
  assert.deepEqual([world.receipts.length, world.images.length], [1, lost ? 0 : 1]);
  await page.mouse.move(640, 4);
  await page.clock.fastForward(11_000);
  assert.equal(await strip.count(), 1, 'chưa tới 12 giây');
  await page.clock.fastForward(60_000);
  assert.equal(await strip.count(), lost ? 1 : 0);
  if (!lost) return;
  // Làm đúng theo câu báo: ⋯ của phiếu, Chỉnh sửa, dán lại là ảnh vào phiếu.
  await page.unroute(images);
  await strip.locator('.saved-close').click();
  assert.equal(await strip.count(), 0);
  await addImages(page);
  await paste(page);
  await page.waitForFunction(() => document.querySelector('.image-clip:not(.none)')?.textContent === '1');
  assert.equal(world.images.length, 1);
}));

test('sổ vừa đổi đúng lúc đính ảnh của phiếu mới: ảnh tự gửi lại một lần; sổ đổi liên tiếp thì thôi và nói ảnh chưa lưu', async () => withPage(async ({ page, world }) => {
  const entry = page.locator(section), strip = page.locator('.saved-strip');
  let sends = 0, changes = 1;
  await page.route('**/api/v7/receipts/images', async route => { sends += 1; if (changes) { changes -= 1; world.version += 1; } await route.fallback(); });
  const record = async color => {
    await page.locator('.entry-open').click();
    await entry.locator('.receipt-amount').fill('50000000');
    await paste(page, { color });
    await page.waitForSelector(`${section} .image-thumb`);
    await entry.locator('.entry-today').click();
    await entry.locator('.entry-next').click();
    if (await entry.locator('.entry-dup-ok').count()) await entry.locator('.entry-dup-ok').check();
    await entry.locator('.receipt-save').click();
    await strip.waitFor();
    await settled(page);
  };
  await record('red');
  assert.match(await strip.innerText(), /Kèm 1 ảnh\./);
  assert.deepEqual([sends, world.images.length], [2, 1]);
  await strip.locator('.saved-close').click();
  changes = 9;
  await record('green');
  assert.match(await strip.innerText(), /còn 1 ảnh chưa lưu/);
  assert.deepEqual([sends, world.images.length], [4, 1], 'chỉ gửi lại một lần');
}));

test('dán ảnh vào khung Ghi phiếu thu, ghi phiếu: phiếu trước, ảnh sau; xem và gỡ ảnh có lý do', async () => withPage(async ({ page, world, shot }) => {
  const entry = page.locator(section);
  await page.locator('.entry-open').click();
  await entry.locator('.receipt-date').focus();
  await paste(page, { kind: 'pdf' });
  await page.waitForSelector(`${section} .image-error`);
  assert.match(await entry.locator('.image-error').innerText(), /không phải ảnh/);

  await paste(page);
  await page.waitForSelector(`${section} .image-thumb`);
  // Ảnh vừa dán xem lớn ngay bên trái hộp Ghi phiếu thu: vừa nhìn ảnh vừa gõ số; lưu ý RMB ở nút ⓘ.
  const viewer = page.locator('.image-viewer');
  assert.equal(await viewer.isVisible(), true);
  assert.deepEqual(await viewer.evaluate(node => ['large', 'beside'].map(name => node.classList.contains(name))), [true, true]);
  assert.match(await viewer.innerText(), /Phiếu mới[\s\S]*Chưa lưu/);
  assert.match(await viewer.locator('.image-info').getAttribute('title'), /VND thực nhận/);
  const drawer = await entry.boundingBox(), view = await viewer.boundingBox();
  assert.ok(view.x + view.width <= drawer.x + 1 && view.width > 700, `ảnh đang nhập nằm trái khung ghi: ${JSON.stringify({ drawer, view })}`);
  assert.equal(await viewer.locator('.image-close, .image-download').count(), 0, 'ảnh chưa lưu: thu về khung ghi, không tải');
  await page.waitForFunction(() => document.querySelector('.image-viewer img')?.complete);
  await settled(page);
  assert.equal(world.requests.length, 0, 'dán ảnh chưa gửi lệnh nào');
  await shot('dan-chung-tu-hang-nhap');

  await entry.locator('.receipt-date').fill(today);
  await entry.locator('.receipt-amount').fill('50000000');
  // Nút "Xem lại" đi cùng đường với Enter; bước xem lại ghi số ảnh kèm theo; Ghi phiếu: phiếu trước, ảnh sau.
  await entry.locator('.entry-next').click();
  assert.match(await entry.locator('.entry-review').innerText(), /Chứng từ\s*1 ảnh/);
  await settled(page);
  assert.equal(world.requests.length, 0, 'xem lại chưa gửi lệnh nào');
  await entry.locator('.receipt-save').click();
  await page.waitForFunction(() => document.querySelector('.image-clip:not(.none)')?.textContent === '1');
  const [first, second] = world.requests;
  assert.equal(first.path, '/api/v7/receipts');
  assert.equal(second.path, '/api/v7/receipts/images');
  assert.equal(second.body.pid, 'PH-001');
  assert.match(second.body.content_type, /^image\/(webp|jpeg)$/);
  assert.equal(second.body.expected_version, first.body.expected_version + 1);
  assert.equal(await page.locator('.image-thumb').count(), 0, 'khung nhập hết ảnh sau khi ghi');
  await page.locator('.saved-strip').waitFor();
  assert.match(await page.locator('.saved-strip').innerText(), /Đã ghi phiếu PH-001 · 50\.000\.000 đ[\s\S]*Kèm 1 ảnh\./);

  await page.locator('.image-clip:not(.none)').click();
  await page.waitForFunction(() => document.querySelector('.image-viewer img')?.naturalWidth > 0);
  assert.match(await page.locator('.image-viewer-head').innerText(), /PH-001/);
  assert.equal(await page.locator('.image-thumb-pick').count(), 1);
  await page.locator('.image-remove-open').click();
  await page.locator('.image-remove-confirm').click();
  assert.match(await page.locator('.image-reason-error').innerText(), /Cần ghi lý do/);
  await settled(page);
  assert.equal(world.requests.length, 2);
  await page.locator('.image-reason').fill('Đính nhầm');
  await page.locator('.image-reason').press('Enter');
  await page.waitForFunction(() => document.querySelector('.image-clip')?.classList.contains('none'));
  await settled(page);
  assert.deepEqual(world.requests.at(-1).body.reason, 'Đính nhầm');
  assert.match(await page.locator('.image-viewer').innerText(), /kéo thả ảnh vào đây/);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.image-viewer').isVisible(), false);
}));

test('ảnh đã đính ở sổ khác: cảnh báo, không chặn; mở khung phiếu đã ghi rồi dán thì đính thẳng vào phiếu đó', async () => withPage(async ({ page, world }) => {
  await page.locator('.entry-open').click();
  await page.locator(`${section} .receipt-date`).focus();
  await paste(page, { color: '#a52' });
  await page.waitForSelector(`${section} .image-thumb`);
  const hash = world.finds.at(-1);
  assert.match(hash, /^[0-9a-f]{64}$/);
  world.otherImages = [{ image_id: 7, customer_id: 2, customer_name: 'KHÁCH GIẢ B', pid: 'PH-009', date: '2026-10-21', voided: false, sha256: hash }];
  await page.locator('.image-thumb-drop').click();
  await paste(page, { color: '#a52' });
  await page.waitForSelector(`${section} .image-warn`);
  assert.match(await page.locator(`${section} .image-warn`).innerText(), /phiếu PH-009 của KHÁCH GIẢ B ngày 21\/10\/2026/);
  await page.locator('.image-thumb-drop').click();

  assert.equal(await page.locator('.image-viewer').isVisible(), false, 'bỏ ảnh cuối thì đóng khung');
  // Hộp Ghi phiếu thu khóa sổ phía sau: đóng hộp rồi mới thêm ảnh cho phiếu đã ghi.
  await page.locator('.entry-close').click();
  await viewMonth(page, todayMonth);   // phiếu PH-001 ở tháng hiện tại (SO-GON-05: mỗi tháng một màn)
  await addImages(page);
  await paste(page, { color: '#25a' });
  await page.waitForFunction(() => document.querySelectorAll('.edit-receipt .image-viewer:not([hidden]) .image-thumb-pick').length === 1);
  await settled(page);
  assert.equal(world.requests.at(-1).path, '/api/v7/receipts/images');
  await settled(page);
  assert.equal(world.requests.at(-1).body.pid, 'PH-001');
}, world => {
  world.receipts.push({ id: 1, pid: 'PH-001', date: `${clock}`, method: 'THU TIỀN', amount_vnd: '10', reference: null, voided_by_event: null,
    void_reason: null, allocations: [{ id: 1, month: todayMonth, kind: 'debt', amount_vnd: '10', superseded_by_event: null }] });
}));

test('khung xem ảnh: phiếu chưa có ảnh khung gọn; thanh phóng, kéo ảnh, Ctrl + lăn; bấm ảnh mở xem lớn có số đã ghi; tải ảnh về', async () => withPage(async ({ page, shot }) => {
  const viewer = page.locator('.image-viewer');
  const level = () => viewer.locator('.image-zoom-level').innerText();
  const large = () => viewer.evaluate(node => node.classList.contains('large'));
  const size = () => page.evaluate(() => {
    const body = document.querySelector('.image-viewer-body'), img = body.querySelector('img');
    return { img: img.offsetWidth, body: body.clientWidth, height: body.clientHeight, imgHeight: img.offsetHeight, left: body.scrollLeft, wide: body.scrollWidth };
  });
  await viewMonth(page, todayMonth);
  // Phiếu cấn trừ hai sổ không có hộp Sửa phiếu thu nên ⋯ mở thẳng khung ảnh.
  await page.locator('.pay-row .row-more').first().click();
  await page.locator('.cn-menu').getByRole('menuitem', { name: 'Thêm ảnh chứng từ' }).click();
  await viewer.locator('.image-empty').waitFor();
  // Chưa có ảnh: khung gọn chỉ còn ô dán ảnh (phím Ctrl + V, nút Chọn ảnh), không có nút phóng, tải hay xem lớn.
  assert.equal(await viewer.evaluate(node => node.classList.contains('empty')), true);
  assert.ok((await viewer.boundingBox()).height < 300, 'khung trống không kéo dài hết màn');
  assert.equal(await viewer.locator('.image-zoom-in, .image-download, .image-size').count(), 0);
  assert.equal(await viewer.locator('.image-empty kbd').count(), 2);
  await shot('xem-anh-phieu-chua-co-anh');

  // Ảnh ngang to hơn khung (ảnh chuyển khoản chụp trên máy tính): 100% là vừa khung, cả ảnh nằm trong khung, không có nấc
  // "thấy cả ảnh"; thanh phóng có 6 nấc, nấc đầu đang chọn.
  await paste(page, { color: '#25a', width: 1600, height: 500 });
  await page.waitForFunction(() => document.querySelector('.image-viewer-body img')?.style.width);
  assert.equal(await viewer.evaluate(node => node.classList.contains('empty')), false);
  assert.equal(await large(), false, 'phiếu đã ghi mở khung nhỏ cạnh sổ');
  assert.equal(await level(), '100%');
  assert.equal(await viewer.locator('.image-zoom-out').isDisabled(), true);
  assert.equal(await viewer.locator('.image-zoom-tick').count(), 6);
  assert.equal(await viewer.locator('.image-zoom-tick.on').getAttribute('data-step'), '0');
  assert.equal(await viewer.locator('.image-prev').count(), 0, 'khung nhỏ chuyển ảnh bằng ảnh nhỏ ở đáy');
  const fit = await size();
  assert.ok(fit.img <= fit.body && fit.imgHeight <= fit.height, `vừa khung: ${JSON.stringify(fit)}`);
  // Thông báo "Đã đính ảnh" hiện bên phải khung, không che ảnh nhỏ và thanh phóng ở đáy khung.
  const toast = await page.locator('.cn-toast').first().boundingBox(), frame = await viewer.boundingBox();
  assert.ok(toast.x >= frame.x + frame.width, `thông báo nằm ngoài khung: ${JSON.stringify({ toast, frame })}`);
  await shot('xem-anh-vua-khung');

  await viewer.locator('.image-zoom-in').click();
  assert.equal(await level(), '150%');
  assert.equal(await viewer.locator('.image-zoom-tick.fill').count(), 2);
  assert.ok(Math.abs((await size()).img - fit.img * 1.5) <= 2);
  await viewer.locator('.image-zoom-level').click();
  assert.equal(await level(), '100%');

  // Nấc 200% trên thanh phóng; kéo ảnh sang trái thì xem phần bên phải (kéo không mở xem lớn, không đổi mức); Ctrl + lăn phóng tiếp.
  await viewer.locator('.image-zoom-tick[data-step="2"]').click();
  assert.equal(await level(), '200%');
  const zoomed = await size();
  assert.ok(Math.abs(zoomed.img - fit.img * 2) <= 2 && zoomed.wide > zoomed.body, `phóng 200%: ${JSON.stringify(zoomed)}`);
  const left = Math.max(0, Math.round((zoomed.wide - zoomed.body) / 2) - 80);
  await page.evaluate(value => { document.querySelector('.image-viewer-body').scrollLeft = value; }, left);
  const center = await viewer.locator('.image-viewer-body').boundingBox();
  await page.mouse.move(center.x + center.width / 2, center.y + center.height / 2);
  await page.mouse.down();
  await page.mouse.move(center.x + center.width / 2 - 60, center.y + center.height / 2, { steps: 5 });
  await page.mouse.up();
  assert.ok(Math.abs((await size()).left - (left + 60)) <= 2, 'kéo 60px thì cuộn 60px');
  assert.equal(await level(), '200%', 'kéo không đổi mức phóng');
  assert.equal(await large(), false, 'kéo không mở xem lớn');
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  assert.equal(await level(), '300%');

  // Bấm vào ảnh ở khung nhỏ: xem lớn phủ vùng sổ, ảnh to hơn, cột phải là số đã ghi trên phiếu (số tiền, trừ nợ tháng nào).
  const box = await viewer.locator('.image-viewer-body img').boundingBox();
  await page.mouse.click(Math.max(box.x, center.x) + 20, center.y + 20);
  await page.waitForFunction(() => document.querySelector('.image-viewer.large .image-viewer-body img')?.style.width);
  assert.ok((await viewer.boundingBox()).width > 1100);
  assert.equal(await level(), '100%', 'đổi cỡ khung thì về vừa khung');
  assert.ok((await size()).img > fit.img, 'xem lớn: ảnh to hơn khung nhỏ');
  assert.match(await viewer.locator('.image-facts').innerText(), /Số tiền trên phiếu[\s\S]*10 đ[\s\S]*Cấn trừ[\s\S]*Nợ tháng/);
  await shot('xem-anh-xem-lon');
  // Xem lớn: bấm ảnh mới là phóng 200%; Esc thu về khung nhỏ (khung còn mở), Esc lần nữa mới đóng.
  const big = await viewer.locator('.image-viewer-body img').boundingBox();
  await page.mouse.click(big.x + big.width / 2, big.y + big.height / 2);
  assert.equal(await level(), '200%');
  await page.keyboard.press('Escape');
  assert.equal(await viewer.isVisible(), true);
  assert.equal(await large(), false);
  assert.ok((await viewer.boundingBox()).width < 500);

  // Tải ảnh: đúng tệp đã lưu, tên theo mã phiếu, ngày phiếu, thứ tự ảnh.
  const [download] = await Promise.all([page.waitForEvent('download'), viewer.locator('.image-download').click()]);
  const day = today.replaceAll('/', '-');
  assert.ok([`phieu-PH-001-ngay-${day}-anh-1.webp`, `phieu-PH-001-ngay-${day}-anh-1.jpg`].includes(download.suggestedFilename()),
    download.suggestedFilename());

  // Ảnh thứ hai chụp màn hình điện thoại (ảnh dọc): bấm ảnh nhỏ thứ hai; vừa khung rộng bằng khung, mép trên ảnh, cuộn xuống
  // xem tiếp; − ra nấc thấy cả ảnh (số % nhỏ hơn 100, thêm một nấc).
  await paste(page, { color: '#a52', width: 600, height: 2000 });
  await page.waitForFunction(() => document.querySelectorAll('.image-viewer .image-thumb-pick').length === 2);
  await viewer.locator('.image-thumb-pick[data-index="1"]').click();
  await page.waitForFunction(() => document.querySelector('.image-thumb-pick[data-index="1"]')?.classList.contains('on')
    && document.querySelector('.image-viewer-body img')?.style.width);
  assert.equal(await level(), '100%');
  const tall = await page.evaluate(() => {
    const body = document.querySelector('.image-viewer-body'), img = body.querySelector('img');
    return { img: img.offsetWidth, body: body.clientWidth, top: body.scrollTop, overflow: body.scrollHeight > body.clientHeight };
  });
  assert.ok(Math.abs(tall.img - (tall.body - 16)) <= 2 && tall.overflow && tall.top === 0, `ảnh dọc vừa khung: ${JSON.stringify(tall)}`);
  await shot('xem-anh-doc-vua-khung');
  await viewer.locator('.image-zoom-out').click();
  assert.match(await level(), /^\d{1,2}%$/);
  assert.equal(await viewer.locator('.image-zoom-tick').count(), 7);
  const whole = await size();
  assert.ok(whole.imgHeight <= whole.height, `cả ảnh nằm trong khung: ${JSON.stringify(whole)}`);
  assert.equal(await viewer.locator('.image-zoom-out').isDisabled(), true);

  // Xem lớn ảnh dọc: rộng tối đa 560px (chữ đủ to, cuộn ít); hai ảnh thì có nút ‹ › hai bên ảnh.
  await viewer.locator('.image-size').click();
  await page.waitForFunction(() => document.querySelector('.image-viewer.large .image-viewer-body img')?.style.width);
  assert.ok(Math.abs((await size()).img - 560) <= 2, `ảnh dọc xem lớn rộng 560px: ${JSON.stringify(await size())}`);
  await viewer.locator('.image-prev').click();
  await page.waitForFunction(() => document.querySelector('.image-thumb-pick[data-index="0"]')?.classList.contains('on'));
  assert.equal(await viewer.locator('.image-prev').isDisabled(), true);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  assert.equal(await viewer.isVisible(), false);
}, world => {
  world.receipts.push({ id: 1, pid: 'PH-001', date: `${clock}`, method: 'CẤN TRỪ', amount_vnd: '10', reference: null, voided_by_event: null,
    offset_pair_id: 5, counterparty_customer_id: 2, counterparty_name: 'Khách Thử Hai',
    void_reason: null, allocations: [{ id: 1, month: todayMonth, kind: 'debt', amount_vnd: '10', superseded_by_event: null }] });
}));
