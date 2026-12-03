/* Trình duyệt (Playwright) cho ảnh chứng từ phiếu thu (CHUNG-TU-01). Máy chủ giả, ảnh giả vẽ bằng canvas, không chạm DB. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { clock, todayMonth, withPage, viewMonth, settled } = require('./so-khach-v7-browser-world');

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

test('dán ảnh vào khung Ghi phiếu thu, ghi phiếu: phiếu trước, ảnh sau; xem và gỡ ảnh có lý do', async () => withPage(async ({ page, world, shot }) => {
  const entry = page.locator(section);
  await page.locator('.entry-open').click();
  await entry.locator('.receipt-date').focus();
  await paste(page, { kind: 'pdf' });
  await page.waitForSelector(`${section} .image-error`);
  assert.match(await entry.locator('.image-error').innerText(), /không phải ảnh/);

  await paste(page);
  await page.waitForSelector(`${section} .image-thumb`);
  assert.equal(await page.locator('.image-viewer').isVisible(), true);
  assert.match(await page.locator('.image-viewer').innerText(), /Phiếu đang nhập · ảnh 1\/1[\s\S]*VND thực nhận/);
  await page.waitForFunction(() => document.querySelector('.image-viewer img')?.complete);
  await settled(page);
  assert.equal(world.requests.length, 0, 'dán ảnh chưa gửi lệnh nào');
  await shot('dan-chung-tu-hang-nhap');

  await entry.locator('.receipt-date').fill(today);
  await entry.locator('.receipt-amount').fill('50000000');
  // Nút "Xem lại" đi cùng đường với Enter; bước xem lại ghi số ảnh kèm theo; Ghi phiếu: phiếu trước, ảnh sau.
  await entry.locator('.entry-next').click();
  assert.match(await entry.locator('.entry-review').innerText(), /Kèm 1 ảnh chứng từ/);
  await settled(page);
  assert.equal(world.requests.length, 0, 'xem lại chưa gửi lệnh nào');
  await entry.locator('.receipt-save').click();
  await page.waitForFunction(() => document.querySelector('.image-clip:not(.none)')?.textContent.includes('📎 1'));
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
  assert.match(await page.locator('.image-viewer').innerText(), /Phiếu PH-001 · ảnh 1\/1/);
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
  assert.match(await page.locator('.image-viewer').innerText(), /Phiếu chưa có ảnh/);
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
  // Khung Ghi phiếu thu che cột phiếu thu bên phải (như ngăn phụ phí): đóng khung rồi mới bấm 📎 của phiếu đã ghi.
  await page.locator('.entry-close').click();
  await viewMonth(page, todayMonth);   // phiếu PH-001 ở tháng hiện tại (SO-GON-05: mỗi tháng một màn)
  await page.locator('.pay-row').first().hover();
  await page.locator('.image-clip').first().click();
  assert.match(await page.locator('.image-viewer').innerText(), /Phiếu PH-001[\s\S]*Phiếu chưa có ảnh/);
  await paste(page, { color: '#25a' });
  await page.waitForFunction(() => document.querySelector('.image-viewer')?.innerText.includes('ảnh 1/1'));
  await settled(page);
  assert.equal(world.requests.at(-1).path, '/api/v7/receipts/images');
  await settled(page);
  assert.equal(world.requests.at(-1).body.pid, 'PH-001');
}, world => {
  world.receipts.push({ id: 1, pid: 'PH-001', date: `${clock}`, method: 'THU TIỀN', amount_vnd: '10', reference: null, voided_by_event: null,
    void_reason: null, allocations: [{ id: 1, month: todayMonth, kind: 'debt', amount_vnd: '10', superseded_by_event: null }] });
}));

test('khung xem ảnh: phiếu chưa có ảnh khung gọn; phóng/thu, bấm và kéo ảnh, Ctrl + lăn, Mở lớn, tải ảnh về', async () => withPage(async ({ page, shot }) => {
  const viewer = page.locator('.image-viewer');
  const level = () => viewer.locator('.image-zoom-level').innerText();
  const size = () => page.evaluate(() => {
    const body = document.querySelector('.image-viewer-body'), img = body.querySelector('img');
    return { img: img.offsetWidth, body: body.clientWidth, height: body.clientHeight, imgHeight: img.offsetHeight, left: body.scrollLeft, wide: body.scrollWidth };
  });
  await viewMonth(page, todayMonth);
  await page.locator('.pay-row').first().hover();
  await page.locator('.image-clip').first().click();
  // Chưa có ảnh: khung gọn chỉ còn ô báo chỗ dán, không có nút phóng hay tải.
  assert.equal(await viewer.evaluate(node => node.classList.contains('empty')), true);
  assert.ok((await viewer.boundingBox()).height < 260, 'khung trống không kéo dài hết màn');
  assert.equal(await viewer.locator('.image-zoom-in, .image-download, .image-wide').count(), 0);
  await shot('xem-anh-phieu-chua-co-anh');

  // Ảnh ngang to hơn khung (ảnh chuyển khoản chụp trên máy tính): vừa ngang là cả ảnh nằm trong khung, không có mức Cả ảnh.
  await paste(page, { color: '#25a', width: 1600, height: 500 });
  await page.waitForFunction(() => document.querySelector('.image-viewer-body img')?.style.width);
  assert.equal(await viewer.evaluate(node => node.classList.contains('empty')), false);
  assert.equal(await level(), 'Vừa ngang');
  assert.equal(await viewer.locator('.image-zoom-out').isDisabled(), true);
  assert.equal(await viewer.locator('.image-prev').count(), 0, 'một ảnh thì không có nút chuyển ảnh');
  const fit = await size();
  assert.ok(fit.img <= fit.body && fit.imgHeight <= fit.height, `vừa khung: ${JSON.stringify(fit)}`);
  await shot('xem-anh-vua-khung');

  await viewer.locator('.image-zoom-in').click();
  assert.equal(await level(), '150%');
  assert.ok(Math.abs((await size()).img - fit.img * 1.5) <= 2);
  await viewer.locator('.image-zoom-level').click();
  assert.equal(await level(), 'Vừa ngang');

  // Bấm vào ảnh: phóng 200% quanh chỗ bấm; kéo ảnh sang trái thì xem phần bên phải; bấm lần nữa về vừa khung.
  const box = await viewer.locator('.image-viewer-body img').boundingBox();
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height / 2);
  assert.equal(await level(), '200%');
  const zoomed = await size();
  assert.ok(Math.abs(zoomed.img - fit.img * 2) <= 2 && zoomed.wide > zoomed.body, `phóng 200%: ${JSON.stringify(zoomed)}`);
  assert.ok(zoomed.left > 0, 'chỗ bấm ở nửa phải: khung cuộn sang phải');
  const left = Math.max(0, zoomed.left - 80);
  await page.evaluate(value => { document.querySelector('.image-viewer-body').scrollLeft = value; }, left);
  const center = await viewer.locator('.image-viewer-body').boundingBox();
  await page.mouse.move(center.x + center.width / 2, center.y + center.height / 2);
  await page.mouse.down();
  await page.mouse.move(center.x + center.width / 2 - 60, center.y + center.height / 2, { steps: 5 });
  await page.mouse.up();
  assert.ok(Math.abs((await size()).left - (left + 60)) <= 2, 'kéo 60px thì cuộn 60px');
  assert.equal(await level(), '200%', 'kéo không đổi mức phóng');
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  assert.equal(await level(), '300%');

  // Mở lớn: khung phủ gần cả màn, ảnh vừa khung lớn hơn; Esc về cạnh sổ (khung còn mở), Esc lần nữa mới đóng.
  await viewer.locator('.image-zoom-level').click();
  await viewer.locator('.image-wide').click();
  assert.equal(await viewer.locator('.image-wide').innerText(), 'Về cạnh sổ');
  assert.ok((await viewer.boundingBox()).width > 1200);
  await page.waitForFunction(width => document.querySelector('.image-viewer-body img').offsetWidth > width, fit.img);
  await shot('xem-anh-mo-lon');
  await page.keyboard.press('Escape');
  assert.equal(await viewer.isVisible(), true);
  assert.ok((await viewer.boundingBox()).width < 500);
  assert.equal(await viewer.locator('.image-wide').innerText(), 'Mở lớn');

  // Tải ảnh: đúng tệp đã lưu, tên theo mã phiếu, ngày phiếu, thứ tự ảnh.
  const [download] = await Promise.all([page.waitForEvent('download'), viewer.locator('.image-download').click()]);
  const day = today.replaceAll('/', '-');
  assert.ok([`phieu-PH-001-ngay-${day}-anh-1.webp`, `phieu-PH-001-ngay-${day}-anh-1.jpg`].includes(download.suggestedFilename()),
    download.suggestedFilename());

  // Ảnh thứ hai chụp màn hình điện thoại (ảnh dọc): vừa ngang rộng bằng khung, mép trên ảnh, cuộn xuống xem tiếp; − ra Cả ảnh.
  await paste(page, { color: '#a52', width: 600, height: 2000 });
  await page.waitForFunction(() => document.querySelector('.image-viewer')?.innerText.includes('ảnh 1/2'));
  await viewer.locator('.image-next').click();
  await page.waitForFunction(() => document.querySelector('.image-viewer')?.innerText.includes('ảnh 2/2')
    && document.querySelector('.image-viewer-body img')?.style.width);
  assert.equal(await level(), 'Vừa ngang');
  const tall = await page.evaluate(() => {
    const body = document.querySelector('.image-viewer-body'), img = body.querySelector('img');
    return { img: img.offsetWidth, body: body.clientWidth, top: body.scrollTop, overflow: body.scrollHeight > body.clientHeight };
  });
  assert.ok(Math.abs(tall.img - (tall.body - 16)) <= 2 && tall.overflow && tall.top === 0, `ảnh dọc vừa ngang: ${JSON.stringify(tall)}`);
  await shot('xem-anh-doc-vua-ngang');
  await viewer.locator('.image-zoom-out').click();
  assert.equal(await level(), 'Cả ảnh');
  const whole = await size();
  assert.ok(whole.imgHeight <= whole.height, `cả ảnh nằm trong khung: ${JSON.stringify(whole)}`);
  assert.equal(await viewer.locator('.image-zoom-out').isDisabled(), true);
  await page.keyboard.press('Escape');
  assert.equal(await viewer.isVisible(), false);
}, world => {
  world.receipts.push({ id: 1, pid: 'PH-001', date: `${clock}`, method: 'THU TIỀN', amount_vnd: '10', reference: null, voided_by_event: null,
    void_reason: null, allocations: [{ id: 1, month: todayMonth, kind: 'debt', amount_vnd: '10', superseded_by_event: null }] });
}));
